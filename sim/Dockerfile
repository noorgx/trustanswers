FROM node:24-alpine
WORKDIR /sim
RUN npm init -y >/dev/null && npm install --no-audit --no-fund fastify@5 qs@6 >/dev/null
COPY sim/server.mjs sim/stripe-templates.json ./
EXPOSE 12112
CMD ["node", "server.mjs"]
