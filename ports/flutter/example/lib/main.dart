import 'package:flutter/widgets.dart';
import 'package:glassform/glassform.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await LiquidGlass.precache();
  runApp(const Example());
}

class Example extends StatelessWidget {
  const Example({super.key});

  @override
  Widget build(BuildContext context) => const Directionality(
    textDirection: TextDirection.ltr,
    child: Stack(
      children: [
        Positioned.fill(
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [Color(0xffff3b30), Color(0xffffcc00), Color(0xff007aff)],
                stops: [0.2, 0.5, 0.8],
              ),
            ),
          ),
        ),
        Center(
          child: LiquidGlass(
            tint: Color(0x400a84ff),
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: 40, vertical: 24),
              child: Text('Liquid glass', style: TextStyle(color: Color(0xff000000), fontSize: 20)),
            ),
          ),
        ),
      ],
    ),
  );
}
