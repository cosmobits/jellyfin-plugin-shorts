using Jellyfin.Plugin.Shorts;
using Xunit;

namespace Jellyfin.Plugin.Shorts.Tests;

public sealed class NavigationTests
{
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
