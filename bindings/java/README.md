# glassform for Java

Draws Apple-style liquid glass onto a `BufferedImage` or RGBA bytes. It uses Java's own foreign function API, so there are no dependencies. Java 22 or newer.

## Install

Copy [`Glassform.java`](src/main/java/io/github/gitguy268/glassform/Glassform.java) into your project, or build a jar in this folder with `gradle jar`.

Every release has the library: `glassform-c-macos.tar.gz`, `glassform-c-linux-x64.tar.gz`, `glassform-c-linux-arm64.tar.gz` and `glassform-c-windows-x64.zip` on the [latest release](https://github.com/Gitguy268/glassform/releases/tag/latest). With Rust you can also build it yourself: `cargo build --release -p glassform-ffi`. Set the environment variable `GLASSFORM_LIBRARY` or the system property `glassform.library` to its path.

## Use

```java
import io.github.gitguy268.glassform.Glassform;
import java.io.File;
import javax.imageio.ImageIO;

public class Example {
    public static void main(String[] arguments) throws Exception {
        var photo = ImageIO.read(new File("photo.png"));
        var scene = "{\"shapes\":[{\"x\":40,\"y\":60,\"w\":240,\"h\":80,\"tint\":\"#0a84ff\"}]}";
        ImageIO.write(Glassform.render(photo, scene), "png", new File("out.png"));
    }
}
```

Start Java with `--enable-native-access=ALL-UNNAMED` to avoid a warning. Bad input throws `IllegalArgumentException`.

The scene format is described in the [Rust README](../../crates/glassform/README.md#scene).
