/* Draws the cases written by `cargo run --example scenes ... --raw` and compares them. */
#include "glassform.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { WIDTH = 720, HEIGHT = 480, SIZE = WIDTH * HEIGHT * 4 };
static uint8_t pixels[SIZE + 1], expected[SIZE + 1];
static char scene[65536], error[256];

static size_t load(const char *folder, const char *id, const char *kind, void *data, size_t size) {
    char path[1024];
    snprintf(path, sizeof path, "%s/%s.%s", folder, id, kind);
    FILE *file = fopen(path, "rb");
    if (!file) { fprintf(stderr, "cannot open %s\n", path); exit(1); }
    size_t count = fread(data, 1, size, file);
    fclose(file);
    return count;
}

int main(int argc, char **argv) {
    char path[1024], id[256];
    int count = 0;
    if (argc < 2) return 2;
    snprintf(path, sizeof path, "%s/index.txt", argv[1]);
    FILE *index = fopen(path, "r");
    if (!index) { fprintf(stderr, "cannot open %s\n", path); return 1; }
    for (; fgets(id, sizeof id, index); count++) {
        id[strcspn(id, "\r\n")] = 0;
        scene[load(argv[1], id, "json", scene, sizeof scene - 1)] = 0;
        if (load(argv[1], id, "in", pixels, SIZE) != SIZE || load(argv[1], id, "out", expected, SIZE) != SIZE) return 1;
        if (glassform_render(pixels, SIZE, WIDTH, HEIGHT, scene, error, sizeof error)) { fprintf(stderr, "%s\n", error); return 1; }
        if (memcmp(pixels, expected, SIZE)) { fprintf(stderr, "%s differs\n", id); return 1; }
    }
    fclose(index);
    if (count != 41) { fprintf(stderr, "%d cases instead of 41\n", count); return 1; }
    if (glassform_render(pixels, SIZE - 4, WIDTH, HEIGHT, scene, error, sizeof error) != GLASSFORM_BAD_SIZE || !*error) return 1;
    if (glassform_render(pixels, SIZE, WIDTH, HEIGHT, "{", error, sizeof error) != GLASSFORM_BAD_SCENE || !*error) return 1;
    if (glassform_render(NULL, 0, 0, 0, NULL, NULL, 0) != GLASSFORM_BAD_ARGUMENT) return 1;
    puts("ok");
    return 0;
}
