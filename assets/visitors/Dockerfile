FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends blender gltfpack python3-numpy \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /repo
