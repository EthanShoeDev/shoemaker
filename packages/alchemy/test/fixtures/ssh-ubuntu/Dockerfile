FROM ubuntu:24.04
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends openssh-server sudo ca-certificates \
 && mkdir -p /run/sshd \
 && useradd -m -s /bin/bash alchemy \
 && echo 'alchemy ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/alchemy \
 && useradd -m -s /bin/bash asker \
 && echo 'asker ALL=(ALL) ALL' > /etc/sudoers.d/asker \
 && printf 'PasswordAuthentication yes\nKbdInteractiveAuthentication no\n' > /etc/ssh/sshd_config.d/password.conf
COPY start.sh /start.sh
CMD ["sh", "/start.sh"]
