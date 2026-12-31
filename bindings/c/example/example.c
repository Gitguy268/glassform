/* Draws a glass button over stripes and writes it as a PPM image. */
#include "glassform.h"
#include <stdio.h>

enum { WIDTH = 320, HEIGHT = 200 };
static uint8_t pixels[WIDTH * HEIGHT * 4];

int main(int argc, char **argv) {
    for (int i = 0; i < WIDTH * HEIGHT; i++) {
        uint8_t shade = i % WIDTH / 20 % 2 ? 230 : 40;
        pixels[i * 4] = shade;
        pixels[i * 4 + 1] = 120;
        pixels[i * 4 + 2] = 200;
        pixels[i * 4 + 3] = 255;
    }

    const char *scene = "{\"shapes\":[{\"x\":40,\"y\":60,\"w\":240,\"h\":80,\"variant\":\"clear\"}]}";
    char error[256];
    if (glassform_render(pixels, sizeof pixels, WIDTH, HEIGHT, scene, error, sizeof error) != GLASSFORM_OK) {
        fprintf(stderr, "glassform: %s\n", error);
        return 1;
    }

    FILE *file = fopen(argc > 1 ? argv[1] : "glass.ppm", "wb");
    if (!file) return 1;
    fprintf(file, "P6 %d %d 255\n", WIDTH, HEIGHT);
    for (int i = 0; i < WIDTH * HEIGHT; i++) fwrite(pixels + i * 4, 1, 3, file);
    return fclose(file);
}
