.PHONY: help website build run test lint e2e docker

VERSION ?= dev

help: ## List the available commands
	@awk -F ':.*## ' '/^[a-z0-9-]+:.*## / { printf "%-10s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

website: ## Build the website
	cd web && npm ci --no-audit --no-fund && npm run build

build: website ## Build the self-contained executable
	go build -trimpath -ldflags "-s -w -X main.version=$(VERSION)" -o bin/gta-6-guide ./cmd/gta-6-guide

run: build ## Build and start the server on port 8988
	./bin/gta-6-guide

test: ## Run the Go and website unit tests
	go run ./cmd/gta-6-guide validate
	go test ./...
	cd web && npm test

lint: ## Check code style
	golangci-lint run
	cd web && npm run lint

e2e: website ## Run the browser tests
	cd web && npm run e2e

docker: ## Build the Docker image
	docker build --build-arg VERSION=$(VERSION) -t gta-6-guide .
