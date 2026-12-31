// flutter test --enable-impeller. Draws the test scenes to GLASSFORM_OUT, to compare them with Apple's glass.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:glassform/glassform.dart';
import 'package:glassform_example/main.dart';

final fidelity = Directory('../../../fidelity').absolute.path;

Color color(String? hex) {
  if (hex == null) return const Color(0x00000000);
  final value = int.parse(hex.substring(1), radix: 16);
  return hex.length > 7 ? Color(value >> 8 | (value & 0xff) << 24) : Color(value | 0xff000000);
}

Future<ui.Image> background(WidgetTester tester, String name) async =>
    (await tester.runAsync(() => decodeImageFromList(File('$fidelity/backgrounds/$name.png').readAsBytesSync())))!;

Future<ui.Image> draw(WidgetTester tester, List<Widget> children) async {
  final key = GlobalKey();
  tester.view.physicalSize = const Size(720, 480);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(RepaintBoundary(
    key: key,
    child: MediaQuery(
      data: const MediaQueryData(),
      child: Directionality(textDirection: TextDirection.ltr, child: Stack(children: children)),
    ),
  ));
  return shot(tester, key);
}

Future<ui.Image> shot(WidgetTester tester, GlobalKey key) async => (await tester
    .runAsync(() => (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2)))!;

Future<List<int>> bytes(WidgetTester tester, ui.Image image, ui.ImageByteFormat format) async =>
    (await tester.runAsync(() => image.toByteData(format: format)))!.buffer.asUint8List();

void main() {
  setUpAll(LiquidGlass.precache);

  testWidgets('draws the test scenes', (tester) async {
    expect(ui.ImageFilter.isShaderFilterSupported, isTrue, reason: 'run with --enable-impeller');
    final out = Platform.environment['GLASSFORM_OUT'];
    final scenes = (jsonDecode(File('$fidelity/scenes.json').readAsStringSync()) as Map)['scenes'] as List;
    for (final scene in scenes.where((scene) => (scene['shapes'] as List).length == 1)) {
      final shape = scene['shapes'][0] as Map;
      double number(String key) => (shape[key] as num).toDouble();
      final image = await draw(tester, [
        Positioned.fill(child: RawImage(image: await background(tester, scene['background'] as String), fit: BoxFit.fill)),
        Positioned(
          left: number('x'),
          top: number('y'),
          width: number('w'),
          height: number('h'),
          child: LiquidGlass(
            variant: shape['variant'] == 'clear' ? GlassVariant.clear : GlassVariant.regular,
            cornerRadius: shape['shape'] == 'rect' ? number('radius') : double.infinity,
            tint: color(shape['tint'] as String?),
            brightness: scene['appearance'] == 'dark' ? Brightness.dark : Brightness.light,
          ),
        ),
      ]);
      if (out != null) {
        File('$out/${scene['id']}.png')
          ..createSync(recursive: true)
          ..writeAsBytesSync(await bytes(tester, image, ui.ImageByteFormat.png));
      }
    }
  });

  testWidgets('follows the scroll position without painting again', (tester) async {
    final picture = await background(tester, 'stripes');
    final controller = ScrollController();
    addTearDown(controller.dispose);
    final backdrop = Positioned.fill(child: RawImage(image: picture, fit: BoxFit.fill));
    const glass = LiquidGlass(brightness: Brightness.light);
    final key = GlobalKey();
    tester.view.physicalSize = const Size(720, 480);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(RepaintBoundary(
      key: key,
      child: MediaQuery(
        data: const MediaQueryData(),
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: Stack(children: [
            backdrop,
            SingleChildScrollView(
              controller: controller,
              child: const RepaintBoundary(
                child: SizedBox(width: 360, height: 600, child: Padding(padding: EdgeInsets.fromLTRB(70, 136, 70, 396), child: glass)),
              ),
            ),
          ]),
        ),
      ),
    ));
    controller.jumpTo(50);
    await tester.pump();
    final scrolled = await bytes(tester, await shot(tester, key), ui.ImageByteFormat.rawRgba);
    final placed = await bytes(
      tester,
      await draw(tester, [backdrop, const Positioned(left: 70, top: 86, width: 220, height: 68, child: glass)]),
      ui.ImageByteFormat.rawRgba,
    );
    expect(scrolled, placed);
  });

  testWidgets('is solid with high contrast', (tester) async {
    final picture = await background(tester, 'stripes');
    final image = await draw(tester, [
      Positioned.fill(child: RawImage(image: picture, fit: BoxFit.fill)),
      const Positioned(
        left: 70,
        top: 86,
        width: 220,
        height: 68,
        child: MediaQuery(data: MediaQueryData(highContrast: true), child: LiquidGlass(brightness: Brightness.light)),
      ),
    ]);
    final pixels = await bytes(tester, image, ui.ImageByteFormat.rawRgba);
    for (final x in [200, 300, 500]) {
      expect(pixels.sublist((240 * 720 + x) * 4, (240 * 720 + x) * 4 + 3), [0xf5, 0xf5, 0xf5]);
    }
  });

  testWidgets('the example draws', (tester) async {
    await tester.pumpWidget(const Example());
    expect(find.text('Liquid glass'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
