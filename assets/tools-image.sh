image=skyline-visitor-tools:$(git hash-object assets/visitors/Dockerfile)
docker image inspect "$image" >/dev/null 2>&1 || docker build -q -t "$image" assets/visitors
