//! Apple-style liquid glass drawn onto RGBA pixels. Link with glassform_ffi.
const std = @import("std");

extern fn glassform_render(
    pixels: [*]u8,
    pixels_len: usize,
    width: usize,
    height: usize,
    scene: [*:0]const u8,
    message: ?[*]u8,
    message_size: usize,
) i32;

pub const Error = error{ BadSize, BadScene, Internal };

/// Draws the glass of a JSON scene onto 8-bit sRGB RGBA pixels, in place.
/// `message` gets the reason of an error and may be empty.
pub fn render(pixels: []u8, width: usize, height: usize, scene: [:0]const u8, message: []u8) Error!void {
    return switch (glassform_render(pixels.ptr, pixels.len, width, height, scene.ptr, message.ptr, message.len)) {
        0 => {},
        1 => error.BadSize,
        2 => error.BadScene,
        else => error.Internal,
    };
}

/// The text `render` left in `message`.
pub fn text(message: []const u8) []const u8 {
    return std.mem.sliceTo(message, 0);
}

fn load(comptime format: []const u8, arguments: anytype, buffer: []u8) ![]u8 {
    var path: [1024]u8 = undefined;
    const file = std.c.fopen(try std.fmt.bufPrintSentinel(&path, format, arguments, 0), "rb") orelse return error.FileNotFound;
    defer _ = std.c.fclose(file);
    return buffer[0..std.c.fread(buffer.ptr, 1, buffer.len, file)];
}

// The cases come from `cargo run --release --example scenes ... --raw` (see bindings/test.sh).
test "matches Rust" {
    const folder = std.mem.span(std.c.getenv("GLASSFORM_CASES") orelse return error.SkipZigTest);
    const size = 720 * 480 * 4;
    const allocator = std.testing.allocator;
    const pixels = try allocator.alloc(u8, size);
    defer allocator.free(pixels);
    const expected = try allocator.alloc(u8, size);
    defer allocator.free(expected);
    var index: [8192]u8 = undefined;
    var ids = std.mem.tokenizeScalar(u8, try load("{s}/index.txt", .{folder}, &index), '\n');
    var count: usize = 0;
    while (ids.next()) |id| : (count += 1) {
        _ = try load("{s}/{s}.in", .{ folder, id }, pixels);
        _ = try load("{s}/{s}.out", .{ folder, id }, expected);
        var scene = std.mem.zeroes([65536]u8);
        const json = try load("{s}/{s}.json", .{ folder, id }, scene[0 .. scene.len - 1]);
        try render(pixels, 720, 480, scene[0..json.len :0], &.{});
        try std.testing.expect(std.mem.eql(u8, pixels, expected));
    }
    try std.testing.expectEqual(41, count);
}

test "refuses bad input" {
    var pixels: [100 * 60 * 4]u8 = @splat(0);
    var message: [256]u8 = undefined;
    try std.testing.expectError(error.BadSize, render(&pixels, 101, 60, "{}", &message));
    try std.testing.expect(text(&message).len > 0);
    try std.testing.expectError(error.BadScene, render(&pixels, 100, 60, "{", &message));
    try std.testing.expectError(error.BadScene, render(&pixels, 100, 60, "{", &.{}));
}
