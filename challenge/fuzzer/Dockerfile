# Pinned to the same version as package.json so the image's preinstalled
# browsers match what @playwright/test expects.
FROM mcr.microsoft.com/playwright:v1.66.0-noble

WORKDIR /work

# Install dependencies before copying sources so code edits reuse this layer.
COPY package.json ./
RUN npm install --no-audit --no-fund

COPY . .

# Tests serve the local fixture themselves and run headless.
CMD ["npm", "test"]
