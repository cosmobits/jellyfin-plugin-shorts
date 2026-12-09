using System.Reflection;
using System.Reflection.Emit;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Jellyfin.Plugin.Shorts;
using Xunit;

namespace Jellyfin.Plugin.Shorts.Tests;

public sealed class NavigationTests
{
    [Fact]
    public async Task RegistersInPluginPagesExactIndexPipelineAcrossAssemblyContexts()
    {
        // Emulate the dependency's public reflection API without installing it.
        var assembly = AssemblyBuilder.DefineDynamicAssembly(new AssemblyName("Jellyfin.Plugin.FileTransformation"), AssemblyBuilderAccess.Run);
        var module = assembly.DefineDynamicModule("Registration");
        var type = module.DefineType("Jellyfin.Plugin.FileTransformation.PluginInterface", TypeAttributes.Public);
        var method = type.DefineMethod("RegisterTransformation", MethodAttributes.Public | MethodAttributes.Static, typeof(void), [typeof(TestTransformationPayload)]);
        var il = method.GetILGenerator();
        il.Emit(OpCodes.Ldarg_0);
        il.Emit(OpCodes.Call, typeof(TestTransformationPayload).GetMethod(nameof(TestTransformationPayload.Capture))!);
        il.Emit(OpCodes.Ret);
        type.CreateType();

        await new StartupTask(NullLogger<StartupTask>.Instance).ExecuteAsync(new Progress<double>(), CancellationToken.None);

        using var payload = JsonDocument.Parse(TestTransformationPayload.Registered!);
        // The dependency selects one pipeline. A different regex key is skipped
        // when Plugin Pages has already registered the exact "index.html" key.
        Assert.Equal("index.html", payload.RootElement.GetProperty("fileNamePattern").GetString());
        Assert.Equal(typeof(NavigationTransformation).FullName, payload.RootElement.GetProperty("callbackClass").GetString());
        Assert.Equal(nameof(NavigationTransformation.IndexHtml), payload.RootElement.GetProperty("callbackMethod").GetString());
    }

    [Fact]
    public void InjectsHeaderScriptOnceWithoutChangingExistingPageScripts()
    {
        const string html = "<html><body><script src=\"PluginPages/inject.js\"></script></body></html>";
        var result = NavigationTransformation.IndexHtml(new WebPatchPayload { Contents = html });
        Assert.Contains("data-shorts-header-script", result);
        Assert.Contains("PluginPages/inject.js", result);
        Assert.Contains("#/userpluginsettings.html?pageUrl=/Shorts/Page", result);
        Assert.Equal(result, NavigationTransformation.IndexHtml(new WebPatchPayload { Contents = result }));
    }
}

public sealed class TestTransformationPayload
{
    public static string? Registered { get; private set; }
    public string Json { get; init; } = "";
    public static TestTransformationPayload Parse(string json) => new() { Json = json };
    public static void Capture(TestTransformationPayload payload) => Registered = payload.Json;
}
