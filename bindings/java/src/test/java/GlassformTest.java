import io.github.gitguy268.glassform.Glassform;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;

/** Run with GLASSFORM_LIBRARY and GLASSFORM_CASES set (see bindings/test.sh). */
public class GlassformTest {
    public static void main(String[] arguments) throws Exception {
        List<Path> scenes;
        try (var files = Files.list(Path.of(System.getenv("GLASSFORM_CASES")))) {
            scenes = files.filter(file -> file.toString().endsWith(".json")).toList();
        }
        check(scenes.size() == 41, "there are 41 cases");
        for (Path scene : scenes) {
            String name = scene.getFileName().toString().replace(".json", "");
            byte[] pixels = Files.readAllBytes(scene.resolveSibling(name + ".in"));
            Glassform.render(pixels, 720, 480, Files.readString(scene));
            check(Arrays.equals(pixels, Files.readAllBytes(scene.resolveSibling(name + ".out"))), name);
        }

        BufferedImage image = new BufferedImage(100, 60, BufferedImage.TYPE_INT_RGB);
        BufferedImage drawn = Glassform.render(image, "{\"shapes\":[{\"x\":20,\"y\":20,\"w\":60,\"h\":20}]}");
        check(drawn.getRGB(50, 30) != 0xff000000 && drawn.getRGB(1, 1) == 0xff000000 && image.getRGB(50, 30) == 0xff000000, "images work");

        byte[] blank = new byte[100 * 60 * 4];
        refuses(() -> Glassform.render(blank, 101, 60, "{}"));
        refuses(() -> Glassform.render(blank, 100, 60, "{"));
        refuses(() -> Glassform.render(blank, 100, 60, "{}\0"));
        refuses(() -> Glassform.render(blank, -100, -60, "{}"));
        System.out.println("ok");
    }

    private static void refuses(Runnable action) {
        try {
            action.run();
        } catch (IllegalArgumentException error) {
            check(!error.getMessage().isEmpty(), "the error has a message");
            return;
        }
        check(false, "bad input is refused");
    }

    private static void check(boolean right, String what) {
        if (!right) {
            throw new AssertionError(what);
        }
    }
}
