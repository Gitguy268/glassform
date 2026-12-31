// The same call from C++.
#include "glassform.h"
#include <cstdint>
#include <array>
#include <iostream>
#include <vector>

int main() {
    constexpr std::size_t width = 320, height = 200;
    std::vector<std::uint8_t> pixels(width * height * 4, 128);
    std::array<char, 256> error{};
    const char *scene = R"({"appearance":"dark","shapes":[{"x":40,"y":60,"w":240,"h":80,"tint":"#0a84ff"}]})";
    if (glassform_render(pixels.data(), pixels.size(), width, height, scene, error.data(), error.size()) != GLASSFORM_OK) {
        std::cerr << error.data() << '\n';
        return 1;
    }
    std::cout << "blue in the middle: " << int(pixels[(100 * width + 160) * 4 + 2]) << '\n';
}
