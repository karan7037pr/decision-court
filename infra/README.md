# Putting the court online

The website runs on Vercel. The backend (API, voices and saved verdicts) runs on one AWS server with Docker.
Caddy, in front of the API, gets the HTTPS certificate by itself.

## 1. The AWS server

1. Create an AWS account and choose the **free plan**.
2. In **Billing**, create a budget that emails you, so you can see the credits go down.
3. In **EC2**, launch an instance:
   - Image: Ubuntu LTS, 64-bit (x86)
   - Type: `t3.small` (2 GB of memory; 1 GB is too little)
   - Key pair: create one and keep the file safe; it is how you log in
   - Network: allow SSH from **My IP** only, and HTTP and HTTPS from anywhere
   - Storage: 20 GB, gp3
4. In **Elastic IPs**, allocate an address and associate it with the instance, so the address never changes.

## 2. The backend

Log in with `ssh -i your-key.pem ubuntu@YOUR-IP`, then install Docker:

```bash
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 docker-buildx
```

The repository is private, so give the server a read-only key. Create it, then add the printed line on GitHub under
**Settings → Deploy keys** (leave write access off):

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519 && cat ~/.ssh/id_ed25519.pub
```

```bash
git clone git@github.com:karan7037pr/decision-court.git && cd decision-court/infra && cp .env.example .env && nano .env
```

Fill in `.env`. `API_DOMAIN` can be the IP address with dashes, such as `203-0-113-7.sslip.io`. Then start it:

```bash
sudo docker compose up -d --build
```

`https://YOUR-API-DOMAIN/healthz` should now answer `{"status":"ok"}`.

## 3. The website

1. On Vercel, import the repository and set **Root Directory** to `apps/web`.
2. Add the environment variable `NEXT_PUBLIC_API_URL` with the value `https://YOUR-API-DOMAIN`, then deploy.
3. On the server, set `WEB_ORIGINS` in `.env` to the Vercel address and run `sudo docker compose up -d` again.

## Later

- **Update:** `git pull && sudo docker compose up -d --build`. A trial that is running is lost.
- **Logs:** `sudo docker compose logs -f api`
- **Verdicts** are in the `verdicts` volume. `docker compose down` keeps them; `docker compose down -v` deletes them.
- **The AWS free plan ends after 6 months**, or earlier if the credits run out, and the account then closes. Copy the
  verdicts and move the backend before that.
