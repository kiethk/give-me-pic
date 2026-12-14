---
title: Spring Boot RestClient HTTP/1.1 for Python uvicorn
author: Kiethk
date: 2026-12-14
branch: main
id: l-1ffbe99e
scope: repo
status: active
src: agent
---

Decided: Force HttpClient.Version.HTTP_1_1 via JdkClientHttpRequestFactory on IngestionServiceClient RestClient.Builder (10s connect, 30s read timeout). Tried and ruled out: Default Spring Boot RestClient.Builder with Java 21 HttpClient (defaults to HTTP_2), which sends cleartext Upgrade: h2c and HTTP2-Settings headers over http:// and causes Python uvicorn (h11) to reject requests with WARNING: Unsupported upgrade request / Invalid HTTP request received.
