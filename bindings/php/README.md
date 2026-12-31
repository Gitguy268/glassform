# glassform for PHP

Draws Apple-style liquid glass onto RGBA pixels, through the FFI extension. PHP 8.1 or newer.

## Install

Copy [`Glassform.php`](Glassform.php) into your project. PHP allows FFI on the command line by default; for a web server set `ffi.enable=true` in `php.ini`.

Every release has the library: `glassform-c-macos.tar.gz`, `glassform-c-linux-x64.tar.gz`, `glassform-c-linux-arm64.tar.gz` and `glassform-c-windows-x64.zip` on the [latest release](https://github.com/Gitguy268/glassform/releases/tag/latest). With Rust you can also build it yourself: `cargo build --release -p glassform-ffi`. Set the environment variable `GLASSFORM_LIBRARY` to its path.

## Use

```php
<?php
require 'Glassform.php';

$pixels = str_repeat("\0", 320 * 200 * 4); // RGBA, 8-bit sRGB
$scene = ['shapes' => [['x' => 40, 'y' => 60, 'w' => 240, 'h' => 80, 'tint' => '#0a84ff']]];
$drawn = Glassform::render($pixels, 320, 200, $scene);
echo 'blue in the middle: ', ord($drawn[(100 * 320 + 160) * 4 + 2]), "\n";
```

It returns a new string, and bad input throws `InvalidArgumentException`.

The scene format is described in the [Rust README](../../crates/glassform/README.md#scene).
