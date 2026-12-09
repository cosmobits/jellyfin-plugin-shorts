using System.Reflection;

namespace Jellyfin.Plugin.Shorts;

public sealed class WebPatchPayload
{
    public string Contents { get; set; } = "";
}

public static class NavigationTransformation
{
    public static string IndexHtml(WebPatchPayload payload)
    {
        if (payload.Contents.Contains("data-shorts-header-script", StringComparison.Ordinal)) return payload.Contents;
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Jellyfin.Plugin.Shorts.Web.navigation.js")!;
        using var reader = new StreamReader(stream);
        return payload.Contents.Replace("</body>", $"<script data-shorts-header-script>\n{reader.ReadToEnd()}\n</script></body>", StringComparison.OrdinalIgnoreCase);
    }
}
