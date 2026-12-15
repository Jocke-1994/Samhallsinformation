FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY . .
RUN dotnet publish -c Release -o /app

# Exakt version: med bara "10.0" kan bygget återanvända en äldre, sparad avbildning utan
# säkerhetsrättningar. Dependabot föreslår nya versioner.
FROM mcr.microsoft.com/dotnet/aspnet:10.0.16
RUN apt-get update && apt-get install -y libgssapi-krb5-2 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "Samhallsinformation.dll"]
