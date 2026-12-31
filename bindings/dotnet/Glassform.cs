using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;

namespace Glassform;

/// <summary>Apple-style liquid glass drawn onto RGBA pixels.</summary>
/// <remarks>
/// Needs the glassform_ffi library: put it next to your program, or set the
/// environment variable GLASSFORM_LIBRARY to its path.
/// </remarks>
public static partial class Glass
{
    private const string Library = "glassform_ffi";

    static Glass() => NativeLibrary.SetDllImportResolver(typeof(Glass).Assembly, Resolve);

    /// <summary>Draws the glass of a scene onto the pixels, in place.</summary>
    /// <param name="pixels">width * height * 4 bytes of 8-bit sRGB RGBA</param>
    /// <param name="width">width in pixels</param>
    /// <param name="height">height in pixels</param>
    /// <param name="scene">the scene as JSON</param>
    /// <exception cref="ArgumentException">The size or the scene is wrong.</exception>
    public static void Render(Span<byte> pixels, int width, int height, string scene)
    {
        ArgumentNullException.ThrowIfNull(scene);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(width);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(height);
        if (scene.Contains('\0'))
        {
            throw new ArgumentException("invalid scene: it holds a zero byte", nameof(scene));
        }
        Span<byte> error = stackalloc byte[512];
        if (Native(pixels, (nuint)pixels.Length, (nuint)width, (nuint)height, scene, error, (nuint)error.Length) != 0)
        {
            var end = error.IndexOf((byte)0);
            // An empty buffer reaches the library as a null pointer, which has its own message.
            throw new ArgumentException(Encoding.UTF8.GetString(error[..end]));
        }
    }

    [LibraryImport(Library, EntryPoint = "glassform_render", StringMarshalling = StringMarshalling.Utf8)]
    private static partial int Native(Span<byte> pixels, nuint pixelsLength, nuint width, nuint height, string scene, Span<byte> error, nuint errorSize);

    private static IntPtr Resolve(string name, Assembly assembly, DllImportSearchPath? path)
    {
        var file = Environment.GetEnvironmentVariable("GLASSFORM_LIBRARY");
        return name == Library && !string.IsNullOrEmpty(file) ? NativeLibrary.Load(file) : IntPtr.Zero;
    }
}
