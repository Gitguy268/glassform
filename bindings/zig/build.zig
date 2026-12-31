const std = @import("std");

/// Offers the module `glassform`. Pass `-Dglassform-library=folder` with the
/// folder that holds the glassform_ffi library when the system does not know it.
pub fn build(b: *std.Build) void {
    const target = b.standardTargetOptions(.{});
    const optimize = b.standardOptimizeOption(.{});
    const folder = b.option([]const u8, "glassform-library", "Folder with the glassform_ffi library");

    const module = b.addModule("glassform", .{
        .root_source_file = b.path("glassform.zig"),
        .target = target,
        .optimize = optimize,
        .link_libc = true,
    });
    if (folder) |path| {
        module.addLibraryPath(.{ .cwd_relative = path });
        module.addRPath(.{ .cwd_relative = path });
    }
    module.linkSystemLibrary("glassform_ffi", .{ .use_pkg_config = .no });

    const tests = b.addRunArtifact(b.addTest(.{ .root_module = module }));
    b.step("test", "Run the tests").dependOn(&tests.step);
}
