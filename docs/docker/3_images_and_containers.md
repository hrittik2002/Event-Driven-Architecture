![[Pasted image 20260108111904.png]]
# A. Dockerfile
A Dockerfile is a simple text file that contains step-by-step instructions on how to build a Docker image.
It defines what goes inside the image — base OS, dependencies, source code, and startup commands.
🧠 Think of a Dockerfile like a recipe card — you write how to prepare your application image.
Example :
```dockerfile
# Dockerfile 
# Step 1: Use a base image 
FROM python:3.12-slim 
# Step 2: Set working directory 
WORKDIR /app 
# Step 3: Copy project files 
COPY . . 
# Step 4: Install dependencies 
RUN pip install -r requirements.txt 
# Step 5: Command to run app 
CMD ["python", "app.py"]

```
## Key Points :
- A Dockerfile is always used with `docker build`
- Each line creates a layer in the final image.
- Layers are cached, making rebuilds fast.
- Keep it minimal, organized, and versioned.
```js
	docker build -t myapp:1.0 .
```
✅ This builds an image named 'myapp' with version '1.0'

---
# B. Docker Image — The Blueprint
A Docker Image is a read-only, layered snapshot of your app environment — created from a Dockerfile. 
It contains:
- Base OS or runtime (e.g. Ubuntu, Node.js, Python)
- App code
- Dependencies
- Configurations
> [!NOTE] Think Like this
> Dockerfile → baked into → Image
## Key Characteristics of Image :
1. Immutable : Once built, cannot be changed directly
2. Layered : Built in layers for efficiency and caching. If you rebuild after editing code, only changed layers rebuild — others are cached.
3. Portable : Runs identically anywhere Docker runs
4. Tagged : Named using `<repository>:<tag>`. Example: `nginx:latest`, `myapp:v1.0`, python:3.12-alpine
## Common Image Commands :
| Command                  | Description                    |
| ------------------------ | ------------------------------ |
| `docker images`          | List all images                |
| `docker pull <image>`    | Download image from Docker Hub |
| `docker rmi <image>`     | Remove an image                |
| `docker inspect <image>` | Show metadata                  |
| `docker history <image>` | Show build history (layers)    |

--- 
# Docker Container — The Running Instance
A Container is a running instance of an image — a lightweight, isolated environment that runs your app.
Analogy:
- Dockerfile -> Recipe
- Image -> Cake batter (We can make multiple baked cake from it)
- Container -> Baked Cake (Running Instance)
## How It Works?
When you run: `docker run nginx`
Docker does:
1. Checks locally is the `nginx` image is there or not.
2. If not found locally it pulls the docker image of `nginx` from Docker-hub.
3. Create a container from the docker image.
4. Adds a writable layer on top
5. Starts the app as a process inside the container
## Container Lifecycle:
|Stage|Command|Description|
|---|---|---|
|**Create**|`docker create`|Create a container (stopped)|
|**Start**|`docker start`|Start a stopped container|
|**Run**|`docker run`|Create + start|
|**Stop**|`docker stop`|Gracefully stop|
|**Remove**|`docker rm`|Delete container|
## Useful Commands
| Command                     | Description                    |
| --------------------------- | ------------------------------ |
| `docker ps`                 | List running containers        |
| `docker ps -a`              | List all (including stopped)   |
| `docker exec -it <id> bash` | Open terminal inside container |
| `docker logs <id>`          | View container logs            |
| `docker rm -f <id>`         | Force remove container         |
## Container Isolation:
Docker uses **Linux kernel features**:
- **Namespaces** → isolate processes, networks, filesystems
- **cgroups** → limit CPU, RAM, I/O usage
Hence, containers feel like mini-VMs but share the same host OS.
## Example:
```js
docker run -d -p 8080:80 nginx
```
- d -> detached mode
- p -> map ports(host:container)
Access app: http://localhost:8080
---
# **D. Docker Hub — The Registry**

**Docker Hub** is a **cloud-based image registry** where:
- Developers **push** their images
- Others **pull** and use them
It’s the **GitHub of Docker Images**.
### Key Functions
- **Public Images**: Thousands of prebuilt images (like `nginx`, `mysql`, `redis`)
- **Private Repositories**: For secure image storage
- **Version Tags**: Manage different builds (`myapp:v1`, `myapp:v2`)
- **Automated Builds**: From connected GitHub repos

### Common Docker Hub Commands

| Command                    | Description                |
| -------------------------- | -------------------------- |
| `docker login`             | Authenticate to Docker Hub |
| `docker pull <repo>:<tag>` | Download image             |
| `docker push <repo>:<tag>` | Upload your image          |
| `docker search <term>`     | Find image                 |

```python
# 1. Build image
docker build -t myusername/myapp:v1 .

# 2. Login
docker login

# 3. Push image
docker push myusername/myapp:v1

# 4. Pull from another system
docker pull myusername/myapp:v1
```

---
# Doubts
## 1. Do we need to rebuild the image every-time we change code?
For Development, No generally we can use volumes, so we don't need to rebuild the image every time.
For Production, Yes we need to rebuild every -time there is any change of code.
**Explanation:**  
Docker images are **immutable snapshots**. If code is copied into the image, changes require a rebuild.  
In development, we **mount local code as a volume** so containers read files live.