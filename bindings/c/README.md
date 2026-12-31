# glassform for C and C++

Draws Apple-style liquid glass onto RGBA pixels: one function, one header.

## Install

Every release has the library: `glassform-c-macos.tar.gz`, `glassform-c-linux-x64.tar.gz`, `glassform-c-linux-arm64.tar.gz` and `glassform-c-windows-x64.zip` on the [latest release](https://github.com/Gitguy268/glassform/releases/tag/latest). With Rust you can also build it yourself: `cargo build --release -p glassform-ffi`.

The static library on Windows also needs `ws2_32`, `userenv`, `ntdll`, `bcrypt` and `synchronization`.

With CMake (and Rust) the project builds it for you:

```cmake
include(FetchContent)
FetchContent_Declare(glassform GIT_REPOSITORY https://github.com/Gitguy268/glassform GIT_TAG main SOURCE_SUBDIR bindings/c)
FetchContent_MakeAvailable(glassform)
target_link_libraries(app PRIVATE glassform::glassform)
```

## Use

```c
#include "glassform.h"
#include <stdio.h>

static uint8_t pixels[320 * 200 * 4]; /* RGBA, 8-bit sRGB */

int main(void) {
    char error[256];
    const char *scene = "{\"shapes\":[{\"x\":40,\"y\":60,\"w\":240,\"h\":80,\"tint\":\"#0a84ff\"}]}";
    if (glassform_render(pixels, sizeof pixels, 320, 200, scene, error, sizeof error) != GLASSFORM_OK) {
        fprintf(stderr, "%s\n", error);
        return 1;
    }
    printf("blue in the middle: %d\n", pixels[(100 * 320 + 160) * 4 + 2]);
}
```

The [example folder](example) has a C program that writes an image, and the same call from C++.

The scene format is described in the [Rust README](../../crates/glassform/README.md#scene).
