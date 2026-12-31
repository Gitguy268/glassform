/// Apple-style liquid glass over whatever is behind it.
library;

import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

enum GlassVariant { regular, clear }

/// Draws liquid glass behind [child].
///
/// The glass refracts everything painted before it, so put it on top in a [Stack].
/// It needs Impeller; elsewhere you get blurred glass without the lens. It cannot
/// be inside an [Opacity], [ShaderMask] or another widget that paints to its own layer.
class LiquidGlass extends StatefulWidget {
  const LiquidGlass({
    super.key,
    this.variant = GlassVariant.regular,
    this.cornerRadius = double.infinity,
    this.cornerSmoothing = 0.6,
    this.tint = const Color(0x00000000),
    this.brightness,
    this.child,
  });

  final GlassVariant variant;

  /// At most half the short side, so the default is a capsule.
  final double cornerRadius;

  /// 0 for circular corners, 0.6 for Apple's.
  final double cornerSmoothing;
  final Color tint;

  /// Follows the system when null.
  final Brightness? brightness;
  final Widget? child;

  /// Loads the shaders. Await it before `runApp` to have glass in the first frame.
  static Future<void> precache() => Future.wait(_Recipe.values.map((recipe) => recipe.load()));

  @override
  State<LiquidGlass> createState() => _LiquidGlassState();
}

enum _Recipe {
  regularLight('regular_light'),
  regularDark('regular_dark'),
  clear('clear');

  const _Recipe(this.file);

  final String file;
  static final _programs = <_Recipe, ui.FragmentProgram>{};

  ui.FragmentProgram? get program => _programs[this];

  Future<void> load() async {
    if (ui.ImageFilter.isShaderFilterSupported) {
      _programs[this] ??= await ui.FragmentProgram.fromAsset('packages/glassform/shaders/$file.frag');
    }
  }
}

class _LiquidGlassState extends State<LiquidGlass> {
  ui.FragmentShader? _shader;
  _Recipe? _recipe;

  void _select(_Recipe recipe) {
    if (recipe == _recipe) return;
    _recipe = recipe;
    _shader?.dispose();
    _shader = recipe.program?.fragmentShader();
    if (_shader == null && ui.ImageFilter.isShaderFilterSupported) {
      recipe.load().then((_) {
        if (mounted && _recipe == recipe) setState(() => _shader = recipe.program?.fragmentShader());
      });
    }
  }

  @override
  void dispose() {
    _shader?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dark = (widget.brightness ?? MediaQuery.platformBrightnessOf(context)) == Brightness.dark;
    _select(widget.variant == GlassVariant.clear
        ? _Recipe.clear
        : dark
        ? _Recipe.regularDark
        : _Recipe.regularLight);
    return _Glass(
      look: _Look(
        shader: _shader,
        cornerRadius: widget.cornerRadius,
        cornerSmoothing: widget.cornerSmoothing,
        tint: widget.tint,
        fill: dark ? const Color(0xff212121) : const Color(0xfff5f5f5),
        solid: MediaQuery.highContrastOf(context),
      ),
      child: widget.child,
    );
  }
}

@immutable
class _Look {
  const _Look({
    required this.shader,
    required this.cornerRadius,
    required this.cornerSmoothing,
    required this.tint,
    required this.fill,
    required this.solid,
  });

  final ui.FragmentShader? shader;
  final double cornerRadius;
  final double cornerSmoothing;
  final Color tint;
  final Color fill;
  final bool solid;

  @override
  bool operator ==(Object other) =>
      other is _Look &&
      other.shader == shader &&
      other.cornerRadius == cornerRadius &&
      other.cornerSmoothing == cornerSmoothing &&
      other.tint == tint &&
      other.fill == fill &&
      other.solid == solid;

  @override
  int get hashCode => Object.hash(shader, cornerRadius, cornerSmoothing, tint, fill, solid);
}

class _Glass extends SingleChildRenderObjectWidget {
  const _Glass({required this.look, super.child});

  final _Look look;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderGlass(look);

  @override
  void updateRenderObject(BuildContext context, _RenderGlass renderObject) => renderObject.look = look;
}

class _RenderGlass extends RenderProxyBox {
  _RenderGlass(this._look);

  _Look _look;
  set look(_Look value) {
    if (value == _look) return;
    _look = value;
    markNeedsPaint();
  }

  @override
  bool get alwaysNeedsCompositing => true;

  @override
  void paint(PaintingContext context, Offset offset) {
    if (size.isEmpty) return;
    final radius = math.max(0.0, math.min(_look.cornerRadius, size.shortestSide / 2));
    if (_look.solid) {
      final shape = RRect.fromRectAndRadius(offset & size, Radius.circular(radius));
      context.canvas.drawRRect(shape, Paint()..color = _look.fill);
      context.canvas.drawRRect(shape, Paint()..color = _look.tint);
      super.paint(context, offset);
      return;
    }
    final glass = (layer as _GlassLayer?) ?? _GlassLayer();
    layer = glass
      ..look = _look
      ..rect = offset & size
      ..radius = radius;
    context.pushLayer(glass, super.paint, offset);
  }
}

/// Paints the glass, then its children. Works out where it is each time the scene is
/// built, because scrolling moves layers without painting them again.
class _GlassLayer extends ContainerLayer {
  late _Look look;
  late Rect rect;
  late double radius;

  /// Room for the shadow.
  static const _margin = 64.0;

  @override
  bool get alwaysNeedsAddToScene => true;

  @override
  void addToScene(ui.SceneBuilder builder) {
    final shader = look.shader;
    if (shader == null) {
      builder.pushClipRRect(RRect.fromRectAndRadius(rect, Radius.circular(radius)));
      builder.pushBackdropFilter(
        ui.ImageFilter.compose(
          outer: ColorFilter.mode(Color.alphaBlend(look.tint, look.fill.withValues(alpha: 0.6)), BlendMode.srcOver),
          inner: ui.ImageFilter.blur(sigmaX: 14.4, sigmaY: 14.4, tileMode: TileMode.mirror),
        ),
      );
    } else {
      builder.pushClipRect(rect.inflate(_margin));
      builder.pushBackdropFilter(_filter(shader));
    }
    builder.pop();
    builder.pop();
    addChildrenToScene(builder);
  }

  ui.ImageFilter _filter(ui.FragmentShader shader) {
    final chain = <ContainerLayer>[this];
    for (var layer = parent; layer != null; layer = layer.parent) {
      chain.add(layer);
    }
    final toScreen = Matrix4.identity();
    for (var i = chain.length - 1; i > 0; i--) {
      chain[i].applyTransform(chain[i - 1], toScreen);
    }
    final screen = MatrixUtils.transformRect(toScreen, rect);
    final scale = screen.height / rect.height;
    // The engine fills in the first two floats, the size of the picture.
    var index = 2;
    for (final value in [
      screen.left, screen.top, screen.width, screen.height,
      look.tint.r, look.tint.g, look.tint.b, look.tint.a,
      radius * scale, look.cornerSmoothing, scale,
    ]) {
      shader.setFloat(index++, value);
    }
    return ui.ImageFilter.shader(shader);
  }
}
