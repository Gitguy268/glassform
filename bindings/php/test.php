<?php
// Run with GLASSFORM_LIBRARY and GLASSFORM_CASES set (see bindings/test.sh).
declare(strict_types=1);
require __DIR__ . '/Glassform.php';

function check(bool $right, string $what): void
{
    if (!$right) {
        fwrite(STDERR, "failed: $what\n");
        exit(1);
    }
}

$cases = glob(getenv('GLASSFORM_CASES') . '/*.json');
check(count($cases) === 41, 'there are 41 cases');
foreach ($cases as $path) {
    $base = substr($path, 0, -5);
    $drawn = Glassform::render(file_get_contents("$base.in"), 720, 480, file_get_contents($path));
    check($drawn === file_get_contents("$base.out"), $base);
}

$pixels = str_repeat("\0", 100 * 60 * 4);
$drawn = Glassform::render($pixels, 100, 60, ['shapes' => [['x' => 20, 'y' => 20, 'w' => 60, 'h' => 20]]]);
check($drawn !== $pixels && $pixels === str_repeat("\0", 100 * 60 * 4), 'the input stays as it is');
check(Glassform::render($pixels, 100, 60, []) === $pixels, 'an empty scene draws nothing');
foreach ([[$pixels, 101, 60, '{}'], [$pixels, 100, 60, '{'], [$pixels, 100, 60, "{}\0"], [$pixels, -100, -60, '{}'], ['', 0, 0, '{}']] as $arguments) {
    try {
        Glassform::render(...$arguments);
        check(false, 'bad input is refused');
    } catch (InvalidArgumentException $error) {
        check($error->getMessage() !== '', 'the error has a message');
    }
}
echo "ok\n";
