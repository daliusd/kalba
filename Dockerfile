FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . ./
RUN npx vitest run && npm run build
RUN find dist -type f \( -name '*.html' -o -name '*.js' -o -name '*.mjs' -o -name '*.css' -o -name '*.wasm' \
    -o -name '*.json' -o -name '*.tar' -o -name '*.svg' -o -name '*.txt' -o -name '*.xml' \) -exec gzip -9 -k {} +

FROM nginx:alpine-slim AS production
RUN rm -rf /usr/share/nginx/html/*
COPY config/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
