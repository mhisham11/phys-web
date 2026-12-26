FROM golang:1.24-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOOS=linux GOMAXPROCS=2
COPY go.mod go.sum ./
RUN go mod download
COPY *.go ./
COPY *.json ./
RUN go build -p 1 -trimpath -ldflags="-s -w" -o /out/formula-lab .

FROM alpine:3.20
RUN adduser -D -H -u 10001 app && mkdir -p /data && chown app:app /data
COPY --from=build /out/formula-lab /usr/local/bin/formula-lab
USER app
EXPOSE 8080
VOLUME ["/data"]
ENTRYPOINT ["/usr/local/bin/formula-lab"]
CMD ["-addr", ":8080", "-data", "/data"]
