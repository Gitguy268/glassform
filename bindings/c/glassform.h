/* glassform: Apple-style liquid glass drawn onto an image. MIT licence. */
#ifndef GLASSFORM_H
#define GLASSFORM_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

enum {
    GLASSFORM_OK = 0,
    GLASSFORM_BAD_SIZE = 1,     /* pixels_len is not width * height * 4 */
    GLASSFORM_BAD_SCENE = 2,    /* the scene is not valid */
    GLASSFORM_BAD_ARGUMENT = 3, /* a null pointer */
    GLASSFORM_INTERNAL = 4
};

/* Draws the glass of a JSON scene onto 8-bit sRGB RGBA pixels, in place.
 * Returns GLASSFORM_OK, or an error with a message in `error`, which is cut to
 * fit `error_size` bytes and may be NULL. Safe to call from several threads. */
int32_t glassform_render(uint8_t *pixels, size_t pixels_len, size_t width, size_t height,
                         const char *scene, char *error, size_t error_size);

#ifdef __cplusplus
}
#endif

#endif
