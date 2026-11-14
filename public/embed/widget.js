(function () {
  const currentScript = document.currentScript;
  if (!currentScript) return;

  const assistantId = currentScript.getAttribute("data-assistant-id") || "asst_bhavani";
  const publicToken = currentScript.getAttribute("data-token") || "prag_pub_bhavani_portfolio";
  const title = currentScript.getAttribute("data-title") || "PersonaRAG Assistant";
  const theme = encodeURIComponent(currentScript.getAttribute("data-theme") || "#4f46e5");

  const baseUrl = new URL(currentScript.src).origin;
  const iframeUrl = `${baseUrl}/embed/assistant/${assistantId}?title=${encodeURIComponent(
    title
  )}&theme=${theme}&token=${encodeURIComponent(publicToken)}`;

  // Create Container
  const container = document.createElement("div");
  container.id = "personarag-widget-container";
  container.style.position = "fixed";
  container.style.bottom = "20px";
  container.style.right = "20px";
  container.style.zIndex = "999999";
  container.style.fontFamily = "system-ui, -apple-system, sans-serif";

  // Create Toggle Button
  const button = document.createElement("button");
  button.id = "personarag-widget-btn";
  button.style.width = "56px";
  button.style.height = "56px";
  button.style.borderRadius = "28px";
  button.style.border = "none";
  button.style.backgroundColor = decodeURIComponent(theme);
  button.style.color = "#ffffff";
  button.style.boxShadow = "0 8px 24px rgba(0,0,0,0.18)";
  button.style.cursor = "pointer";
  button.style.display = "flex";
  button.style.alignItems = "center";
  button.style.justifyContent = "center";
  button.style.transition = "transform 0.2s, box-shadow 0.2s";
  button.innerHTML = "💬";
  button.style.fontSize = "24px";

  // Create Iframe Window
  const iframe = document.createElement("iframe");
  iframe.id = "personarag-widget-iframe";
  iframe.src = iframeUrl;
  iframe.style.width = "380px";
  iframe.style.height = "520px";
  iframe.style.maxHeight = "calc(100vh - 100px)";
  iframe.style.maxWidth = "calc(100vw - 40px)";
  iframe.style.border = "none";
  iframe.style.borderRadius = "16px";
  iframe.style.boxShadow = "0 12px 36px rgba(0,0,0,0.22)";
  iframe.style.position = "absolute";
  iframe.style.bottom = "70px";
  iframe.style.right = "0";
  iframe.style.display = "none";
  iframe.style.transition = "opacity 0.2s";

  let isOpen = false;
  button.onclick = function () {
    isOpen = !isOpen;
    iframe.style.display = isOpen ? "block" : "none";
    button.innerHTML = isOpen ? "✕" : "💬";
    button.style.fontSize = isOpen ? "18px" : "24px";
  };

  container.appendChild(iframe);
  container.appendChild(button);
  document.body.appendChild(container);
})();
