# Android's build tools, and nothing else. Used by ./build. Building it accepts Google's licence for them.
FROM eclipse-temurin:21-jdk
RUN apt-get update && apt-get install -y --no-install-recommends unzip zip && rm -rf /var/lib/apt/lists/*
ENV ANDROID_HOME=/sdk PATH=/sdk/build-tools/35.0.0:$PATH
RUN curl -fsSo /tmp/tools.zip https://dl.google.com/android/repository/commandlinetools-linux-9862592_latest.zip \
  && unzip -q /tmp/tools.zip -d /tmp && mkdir -p /sdk && yes | /tmp/cmdline-tools/bin/sdkmanager --sdk_root=/sdk --licenses >/dev/null \
  && /tmp/cmdline-tools/bin/sdkmanager --sdk_root=/sdk "build-tools;35.0.0" "platforms;android-35" >/dev/null && rm -rf /tmp/tools.zip /tmp/cmdline-tools
