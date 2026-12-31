// Run with GLASSFORM_LIBRARY and GLASSFORM_CASES set (see bindings/test.sh).
using Glassform;

var scenes = Directory.GetFiles(Environment.GetEnvironmentVariable("GLASSFORM_CASES")!, "*.json");
Check(scenes.Length == 41, "there are 41 cases");
foreach (var scene in scenes)
{
    var pixels = File.ReadAllBytes(Path.ChangeExtension(scene, ".in"));
    Glass.Render(pixels, 720, 480, File.ReadAllText(scene));
    Check(pixels.AsSpan().SequenceEqual(File.ReadAllBytes(Path.ChangeExtension(scene, ".out"))), scene);
}

var blank = new byte[100 * 60 * 4];
Refuses(() => Glass.Render(blank, 101, 60, "{}"));
Refuses(() => Glass.Render(blank, 100, 60, "{"));
Refuses(() => Glass.Render(blank, 100, 60, "{}\0"));
Refuses(() => Glass.Render(blank, -100, -60, "{}"));
Refuses(() => Glass.Render([], 100, 60, "{}"));
Refuses(() => Glass.Render(blank, 100, 60, null!));
Console.WriteLine("ok");

static void Refuses(Action action)
{
    try
    {
        action();
    }
    catch (ArgumentException error)
    {
        Check(error.Message != "", "the error has a message");
        return;
    }
    Check(false, "bad input is refused");
}

static void Check(bool right, string what)
{
    if (!right)
    {
        Console.Error.WriteLine($"failed: {what}");
        Environment.Exit(1);
    }
}
