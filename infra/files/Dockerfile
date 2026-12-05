# Londa's files box: where an operator's own system drops its exports, over SFTP, and where Londa
# collects them. Nothing but OpenSSH. Each operator has an account that sees one folder and
# nothing else. There is no password anywhere on it: keys only.
FROM debian:bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends openssh-server \
 && rm -rf /var/lib/apt/lists/* /etc/ssh/ssh_host_* \
 && mkdir -p /run/sshd

COPY sshd_config /etc/ssh/sshd_config
COPY londa-dropbox /usr/local/bin/londa-dropbox
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 755 /usr/local/bin/londa-dropbox /usr/local/bin/entrypoint.sh

VOLUME /data
EXPOSE 2222
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
