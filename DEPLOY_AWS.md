# Deploy JanSetu on AWS for free (one EC2 instance + Docker Compose)

The whole app (Postgres + pgvector, FastAPI, nginx + React) runs on **one small EC2 instance** with the same
`docker-compose.yml` you use locally. That fits the AWS Free Tier:

* Accounts created **before 15 July 2025**: 750 hours/month of `t2.micro` or `t3.micro` for 12 months + 30 GB of EBS storage.
* Accounts created **on or after 15 July 2025**: the Free plan gives sign-up credits (USD 100, up to 200) for 6 months; a `t3.micro` / `t4g.small` costs a few cents an hour out of those credits.

Either way the demo costs you nothing if you use a micro instance and stop it after judging.

> Before you start: in the AWS console open **Billing → Budgets → Create budget → Zero spend budget** so AWS emails you if anything ever starts costing money.

---

## 1. Launch the instance (AWS console, ~5 minutes)

1. Region: **Asia Pacific (Mumbai) ap-south-1** (closest to judges in India).
2. **EC2 → Launch instance**
   * Name: `jansetu`
   * AMI: **Ubuntu Server 24.04 LTS** (marked *Free tier eligible*)
   * Instance type: **t3.micro** (or t2.micro, whichever says *Free tier eligible*)
   * Key pair: **Create new key pair** → `jansetu-key`, type RSA, format `.pem` → it downloads. Keep it safe; never commit it.
   * Network settings → **Edit**:
     * Allow SSH (port 22) from **My IP**
     * **Add security group rule**: type **HTTP**, port 80, source **Anywhere (0.0.0.0/0)**
     * (optional, for HTTPS later) type **HTTPS**, port 443, source Anywhere
   * Storage: **20 GiB gp3** (free tier covers up to 30 GiB)
3. **Launch instance**, then open it and copy its **Public IPv4 address**.

## 2. Connect

From PowerShell on your laptop (in the folder where `jansetu-key.pem` is):

```powershell
ssh -i .\jansetu-key.pem ubuntu@<PUBLIC_IP>
```
If Windows complains about key permissions, run once:
```powershell
icacls .\jansetu-key.pem /inheritance:r /grant:r "$($env:USERNAME):(R)"
```
(Or use **EC2 → Connect → EC2 Instance Connect** in the browser.)

## 3. Install Docker and add swap (on the server)

A micro instance has 1 GB RAM; 2 GB of swap lets the frontend build without running out of memory.

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
exit
```
SSH in again so the docker group applies.

## 4. Get the code and configure

```bash
git clone https://github.com/<your-username>/<your-repo>.git jansetu
cd jansetu
cp .env.example .env
nano .env            # paste PARAM_API_KEY, PARAM_API_URL, PARAM_MODEL; set a strong POSTGRES_PASSWORD
```
In nano: paste with right-click, save with `Ctrl+O`, `Enter`, exit with `Ctrl+X`.

> After 6 pm on 17 Dec the API key stops working. If you committed `backend/snapshots/embedding_cache.jsonl.gz`
> (see README), the deployed app loads all Param 2 vectors from it and keeps working for the bundled data and
> every query you already ran. You can leave `PARAM_API_KEY` set (the model id stays the same, so cached vectors match).

## 5. Start

```bash
docker compose up -d --build        # first build takes ~5-8 min on a micro instance
docker compose ps                   # db, backend, frontend should be "running"/"healthy"
docker compose logs -f backend      # watch indexing + evaluation; Ctrl+C to stop watching
docker compose exec backend python -m app.check_api   # optional: confirm the Param 2 key works
```

Open **http://<PUBLIC_IP>** in your browser. That is your **live demo link** for the submission form.

## 6. Keep the address fixed (recommended)

Stopping and starting an instance changes its public IP. To keep one address:
**EC2 → Elastic IPs → Allocate** → select it → **Associate** with the `jansetu` instance. Use that IP as the demo link.
(Public IPv4 is included in the free tier for 750 h/month for 12 months; release the Elastic IP when you delete the instance, an unattached one is billed.)

## 7. Optional: free HTTPS with a domain name

1. Get a free subdomain at <https://www.duckdns.org> and point it to your Elastic IP.
2. On the server, put Caddy in front (it fetches a Let's Encrypt certificate automatically):
   ```bash
   sed -i 's/"${APP_PORT:-80}:80"/"8080:80"/' docker-compose.yml   # move the app to 8080 internally
   docker compose up -d
   docker run -d --name caddy --restart unless-stopped --network host \
     caddy:2 caddy reverse-proxy --from <yourname>.duckdns.org --to localhost:8080
   ```
   Open port 443 in the security group. Your demo is now `https://<yourname>.duckdns.org` (WebSockets work through Caddy).

## 8. Update after a new `git push`

```bash
cd ~/jansetu && git pull && docker compose up -d --build
```

## 9. After judging (avoid any charges)

* **Stop** the instance (EC2 → Instance state → Stop) — storage stays, compute stops.
* Or **Terminate** it and **release** the Elastic IP when you no longer need the demo.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Page does not load | Security group must allow HTTP 80 from 0.0.0.0/0; `docker compose ps` should show `frontend` running |
| Build killed / very slow | Check swap: `free -h` should show 2 GB swap |
| Yellow "DEV MODE" banner | `PARAM_API_KEY` is empty in `.env` → fill it and `docker compose up -d --force-recreate backend` |
| Red "Setup error … Param 2 Embedding API error" | Wrong URL/header/field: compare `.env` with the API docs; run `docker compose exec backend python -m app.check_api` |
| Live feed not updating | A proxy in front must forward WebSockets for `/api/ws` (nginx config already does) |
