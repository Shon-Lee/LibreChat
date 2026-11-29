SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
# Daily in the host cron timezone; failure goes to local cron mail if configured.
17 2 * * * root /bin/bash /srv/ceo-os/current/deploy/ceo-os/backup.sh
