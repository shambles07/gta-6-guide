# syntax=docker/dockerfile:1

FROM --platform=$BUILDPLATFORM node:22-alpine AS website
WORKDIR /source/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY data/ /source/data/
COPY web/ ./
RUN npm run build

FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS server
ARG TARGETOS TARGETARCH VERSION=dev
WORKDIR /source
COPY go.mod ./
COPY cmd/ cmd/
COPY data/ data/
COPY internal/ internal/
COPY web/embed.go web/
COPY --from=website /source/web/dist/ web/dist/
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o /out/gta-6-guide ./cmd/gta-6-guide
RUN mkdir /out/data

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=server /out/gta-6-guide /gta-6-guide
COPY --from=server --chown=nonroot:nonroot /out/data /data
ENV GTA6_GUIDE_DATA_DIR=/data
VOLUME /data
EXPOSE 8988
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD ["/gta-6-guide", "healthcheck"]
ENTRYPOINT ["/gta-6-guide"]
