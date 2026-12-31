<?php
declare(strict_types=1);

/**
 * Apple-style liquid glass drawn onto RGBA pixels.
 *
 * Needs the FFI extension and the glassform_ffi library: set GLASSFORM_LIBRARY
 * to its path, or put it where the system looks for libraries.
 */
final class Glassform
{
    private const ERROR_SIZE = 512;
    private static ?FFI $library = null;

    /**
     * Returns a copy of the pixels (width * height * 4 bytes, 8-bit sRGB RGBA) with the glass on it.
     *
     * @param array<string, mixed>|string $scene the scene, or its JSON text
     * @throws InvalidArgumentException when the size or the scene is wrong
     */
    public static function render(string $pixels, int $width, int $height, array|string $scene): string
    {
        $length = strlen($pixels);
        $text = is_string($scene) ? $scene : json_encode((object) $scene, JSON_THROW_ON_ERROR);
        if ($width < 1 || $height < 1 || $length === 0) {
            throw new InvalidArgumentException('width and height must be at least 1');
        }
        if (str_contains($text, "\0")) {
            throw new InvalidArgumentException('invalid scene: it holds a zero byte');
        }
        $library = self::$library ??= self::load();
        $buffer = $library->new("uint8_t[$length]");
        FFI::memcpy($buffer, $pixels, $length);
        $error = $library->new('char[' . self::ERROR_SIZE . ']');
        if ($library->glassform_render($buffer, $length, $width, $height, $text, $error, self::ERROR_SIZE) !== 0) {
            throw new InvalidArgumentException(FFI::string($error));
        }
        return FFI::string($buffer, $length);
    }

    private static function load(): FFI
    {
        $name = ['Darwin' => 'libglassform_ffi.dylib', 'Windows' => 'glassform_ffi.dll'][PHP_OS_FAMILY] ?? 'libglassform_ffi.so';
        return FFI::cdef(
            'int32_t glassform_render(uint8_t *pixels, size_t pixels_len, size_t width, size_t height, const char *scene, char *error, size_t error_size);',
            getenv('GLASSFORM_LIBRARY') ?: $name,
        );
    }
}
