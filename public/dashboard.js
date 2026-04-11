const gitUrlInput = document.getElementById("gitUrl");
const deployBtn = document.getElementById("deployBtn");
const deployStatus = document.getElementById("deployStatus");
const deploymentsBody = document.getElementById("deploymentsBody");
const selectedId = document.getElementById("selectedId");
const logsEl = document.getElementById("logs");

let selectedDeploymentId = null;
let logsSocket = null;

deployBtn.addEventListener("click", async () => {
  const gitUrl = gitUrlInput.value.trim();
  if (!gitUrl) {
    deployStatus.textContent = "Please enter a Git URL.";
    return;
  }

  deployBtn.disabled = true;
  deployStatus.textContent = "Creating deployment...";
  try {
    const response = await fetch("/deploy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gitUrl }),
    });

    const payload = await response.json();
    if (!response.ok) {
      deployStatus.textContent = payload.error ?? "Failed to create deployment.";
      return;
    }

    deployStatus.textContent = `Queued: ${payload.deploymentId} (${payload.projectId})`;
    await refreshDeployments();
    selectDeployment(payload.deploymentId);
  } catch (error) {
    deployStatus.textContent = `Request failed: ${error instanceof Error ? error.message : "unknown error"}`;
  } finally {
    deployBtn.disabled = false;
  }
});

async function refreshDeployments() {
  try {
    const response = await fetch("/deployments");
    const payload = await response.json();
    renderDeployments(payload.deployments ?? []);
  } catch {
    deploymentsBody.innerHTML = "<tr><td colspan='5'>Failed to load deployments.</td></tr>";
  }
}

function renderDeployments(deployments) {
  if (deployments.length === 0) {
    deploymentsBody.innerHTML = "<tr><td colspan='5'>No deployments yet.</td></tr>";
    return;
  }

  deploymentsBody.innerHTML = "";

  for (const deployment of deployments) {
    const row = document.createElement("tr");
    row.style.cursor = "pointer";
    row.addEventListener("click", () => selectDeployment(deployment.id));

    const previewUrl = `http://${deployment.projectId}.localhost:3001`;

    row.innerHTML = `
      <td class="mono">${deployment.id}</td>
      <td title="${escapeHtml(deployment.gitUrl)}">${escapeHtml(shorten(deployment.gitUrl, 44))}</td>
      <td><span class="chip ${deployment.status}">${deployment.status}</span></td>
      <td>${
        deployment.status === "READY"
          ? `<a href="${previewUrl}" target="_blank" rel="noreferrer">Open</a>`
          : "-"
      }</td>
      <td>${new Date(deployment.updatedAt).toLocaleTimeString()}</td>
    `;

    deploymentsBody.appendChild(row);
  }
}

function selectDeployment(deploymentId) {
  selectedDeploymentId = deploymentId;
  selectedId.textContent = deploymentId;
  logsEl.textContent = "Connecting...";

  if (logsSocket) {
    logsSocket.close();
    logsSocket = null;
  }

  const wsProtocol = window.location.protocol === "https:" ? "wss" : "ws";
  logsSocket = new WebSocket(
    `${wsProtocol}://${window.location.host}/logs?deploymentId=${encodeURIComponent(deploymentId)}`,
  );

  logsSocket.onmessage = (event) => {
    logsEl.textContent += `${event.data}\n`;
    logsEl.scrollTop = logsEl.scrollHeight;
  };

  logsSocket.onerror = () => {
    logsEl.textContent += "\n[log stream connection error]";
  };
}

function shorten(value, max) {
  if (value.length <= max) {
    return value;
  }

  return `${value.slice(0, max - 1)}…`;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

refreshDeployments();
setInterval(refreshDeployments, 3000);
