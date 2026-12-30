namespace Jellyfin.Plugin.JellyLive;

public sealed class PluginServiceRegistrator : IPluginServiceRegistrator
{
    public void RegisterServices(IServiceCollection serviceCollection, IServerApplicationHost applicationHost)
    {
        serviceCollection.AddSingleton<M3uCategoryService>();
        serviceCollection.AddSingleton<XmltvEpgService>();
        serviceCollection.AddSingleton<M3uSourceClient>();
        serviceCollection.AddSingleton<XtreamClient>();
        serviceCollection.AddSingleton<StalkerClient>();
        serviceCollection.AddSingleton<RadioBrowserClient>();
        serviceCollection.AddSingleton<AudiusClient>();
        serviceCollection.AddSingleton<SourceCatalogService>();
        serviceCollection.AddSingleton<StreamProxyService>();
        serviceCollection.AddSingleton<UserStateService>();
        serviceCollection.AddSingleton<TmdbMetadataService>();
        serviceCollection.AddSingleton<MediaBrowser.Controller.LiveTv.ILiveTvService, JellyLiveNativeTvService>();
        serviceCollection.AddHostedService<FileTransformationRegistrar>();
    }
}
