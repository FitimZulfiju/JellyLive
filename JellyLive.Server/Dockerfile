FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Jellyfin.Plugin.JellyLive/Models/ ./Jellyfin.Plugin.JellyLive/Models/
COPY Jellyfin.Plugin.JellyLive/Services/ ./Jellyfin.Plugin.JellyLive/Services/
COPY JellyLive.Server/ ./JellyLive.Server/
RUN dotnet publish JellyLive.Server/JellyLive.Server.csproj -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/publish .
ENV ASPNETCORE_URLS=http://+:8080
ENV JELLYLIVE_DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD curl -sf http://localhost:8080/health || exit 1
ENTRYPOINT ["dotnet", "JellyLive.Server.dll"]
