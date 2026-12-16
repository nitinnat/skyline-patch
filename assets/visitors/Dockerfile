FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
ARG SNAPSHOT=20261123T000000Z
RUN sed -i "s#^URIs: http://deb.debian.org/\(.*\)#URIs: http://snapshot.debian.org/archive/\1/$SNAPSHOT#" /etc/apt/sources.list.d/debian.sources \
    && ! grep -q deb.debian.org /etc/apt/sources.list.d/debian.sources \
    && apt-get -o Acquire::Check-Valid-Until=false update \
    && cd /tmp \
    && apt-get download blender=4.3.2+dfsg-2 gltfpack=0.22+dfsg-1 python3-numpy=1:2.2.4+ds-1 \
    && case "$(dpkg --print-architecture)" in \
        amd64) printf '%s\n' \
            '72059c2362953cedf7cce468cfc48b87338358731400cd71fd3d688be119daab  blender_4.3.2+dfsg-2_amd64.deb' \
            '2102420d4f5989ad8785450389423d9c9f5f4e3ac20ec90bd7fc01b3a1bff4dd  gltfpack_0.22+dfsg-1_amd64.deb' \
            'eacb51b412e4621e4b6d631a479f6f0589522416e494d8da0e680f1863b5cb44  python3-numpy_1%3a2.2.4+ds-1_amd64.deb' ;; \
        arm64) printf '%s\n' \
            '81b13a5214c2f0f7e14ade6cb19e61b3dbed1a134281a46647a3b4420685c439  blender_4.3.2+dfsg-2_arm64.deb' \
            'e3649e4eba125f198c6c84612f57a6011600a8a7ef667b1ae2c0bc212a518caf  gltfpack_0.22+dfsg-1_arm64.deb' \
            'ae5a3db117f5f1b844da4d0bfd6828c16c401f80c12ae6364b0cdfab61755ab7  python3-numpy_1%3a2.2.4+ds-1_arm64.deb' ;; \
        *) false ;; \
    esac > debs.sha256 \
    && sha256sum -c debs.sha256 \
    && apt-get install -y --no-install-recommends ./*.deb \
    && rm -rf /tmp/* /var/lib/apt/lists/*
WORKDIR /repo
