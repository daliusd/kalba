.PHONY: run build test deploy

PORT ?= 9876

run:
	npm run dev -- --port $(PORT)

build:
	npm ci && npm run build

test:
	npx vitest run

deploy:
	kamal deploy
