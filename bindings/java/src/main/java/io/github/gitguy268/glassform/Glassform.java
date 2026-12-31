package io.github.gitguy268.glassform;

import static java.lang.foreign.ValueLayout.ADDRESS;
import static java.lang.foreign.ValueLayout.JAVA_BYTE;
import static java.lang.foreign.ValueLayout.JAVA_INT;
import static java.lang.foreign.ValueLayout.JAVA_LONG;

import java.awt.image.BufferedImage;
import java.lang.foreign.Arena;
import java.lang.foreign.FunctionDescriptor;
import java.lang.foreign.Linker;
import java.lang.foreign.MemorySegment;
import java.lang.foreign.SymbolLookup;
import java.lang.invoke.MethodHandle;
import java.nio.file.Path;

/**
 * Apple-style liquid glass drawn onto RGBA pixels. Needs a 64-bit Java 22 or newer.
 *
 * <p>Needs the glassform_ffi library: set the system property {@code glassform.library} or the
 * environment variable {@code GLASSFORM_LIBRARY} to its path, or put it where the system looks for
 * libraries. Start Java with {@code --enable-native-access=ALL-UNNAMED} to avoid a warning.
 */
public final class Glassform {
    private static final int ERROR_SIZE = 512;

    private Glassform() {}

    /** Loaded on first use, so a missing library is reported by the call that needs it. */
    private static final class Library {
        static final MethodHandle RENDER = load();

        private static MethodHandle load() {
            String path = System.getProperty("glassform.library", System.getenv("GLASSFORM_LIBRARY"));
            SymbolLookup library = path == null
                    ? SymbolLookup.libraryLookup(System.mapLibraryName("glassform_ffi"), Arena.global())
                    : SymbolLookup.libraryLookup(Path.of(path), Arena.global());
            return Linker.nativeLinker().downcallHandle(
                    library.find("glassform_render").orElseThrow(),
                    FunctionDescriptor.of(JAVA_INT, ADDRESS, JAVA_LONG, JAVA_LONG, JAVA_LONG, ADDRESS, ADDRESS, JAVA_LONG));
        }
    }

    /**
     * Draws the glass of a scene onto the pixels, in place.
     *
     * @param pixels width * height * 4 bytes of 8-bit sRGB RGBA
     * @param width width in pixels
     * @param height height in pixels
     * @param scene the scene as JSON
     * @throws IllegalArgumentException when the size or the scene is wrong
     */
    public static void render(byte[] pixels, int width, int height, String scene) {
        if (width < 1 || height < 1) {
            throw new IllegalArgumentException("width and height must be at least 1");
        }
        if (scene.indexOf('\0') >= 0) {
            throw new IllegalArgumentException("invalid scene: it holds a zero byte");
        }
        try (Arena arena = Arena.ofConfined()) {
            MemorySegment memory = arena.allocateFrom(JAVA_BYTE, pixels);
            MemorySegment error = arena.allocate(ERROR_SIZE);
            int code = (int) Library.RENDER.invokeExact(
                    memory, (long) pixels.length, (long) width, (long) height, arena.allocateFrom(scene), error, (long) ERROR_SIZE);
            if (code != 0) {
                throw new IllegalArgumentException(error.getString(0));
            }
            MemorySegment.copy(memory, JAVA_BYTE, 0, pixels, 0, pixels.length);
        } catch (RuntimeException | Error problem) {
            throw problem;
        } catch (Throwable problem) {
            throw new IllegalStateException(problem);
        }
    }

    /**
     * Returns a copy of an image with the glass of a scene on it.
     *
     * @param image any image; it stays as it is
     * @param scene the scene as JSON
     * @return a new image of type ARGB
     * @throws IllegalArgumentException when the scene is wrong
     */
    public static BufferedImage render(BufferedImage image, String scene) {
        int width = image.getWidth();
        int height = image.getHeight();
        int[] colors = image.getRGB(0, 0, width, height, null, 0, width);
        byte[] pixels = new byte[Math.multiplyExact(colors.length, 4)];
        for (int i = 0; i < colors.length; i++) {
            pixels[i * 4] = (byte) (colors[i] >> 16);
            pixels[i * 4 + 1] = (byte) (colors[i] >> 8);
            pixels[i * 4 + 2] = (byte) colors[i];
            pixels[i * 4 + 3] = (byte) (colors[i] >> 24);
        }
        render(pixels, width, height, scene);
        for (int i = 0; i < colors.length; i++) {
            colors[i] = (pixels[i * 4 + 3] & 255) << 24 | (pixels[i * 4] & 255) << 16 | (pixels[i * 4 + 1] & 255) << 8 | pixels[i * 4 + 2] & 255;
        }
        BufferedImage result = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        result.setRGB(0, 0, width, height, colors, 0, width);
        return result;
    }
}
