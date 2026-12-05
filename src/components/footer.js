import { brandMarkup } from "/components/navbar.js";

export function renderFooter(targetId = "footer") {
  const target = document.getElementById(targetId);
  if (!target) return;
  target.innerHTML = `
    <footer class="site-footer">
      <div class="container">
        <div class="footer-grid">
          <div>
            <a class="brand" href="/index.html" aria-label="Project Green Country home">${brandMarkup()}</a>
            <p style="max-width:390px;margin-top:20px">A Greener Country. A Better Tomorrow. An initiative by Seminatum Farms &amp; Agro Services, Ilorin, Nigeria.</p>
          </div>
          <div class="footer-links" aria-label="Explore">
            <strong>Explore</strong>
            <a href="/impact.html">Our impact</a>
            <a href="/locations.html">Planting locations</a>
            <a href="/get-involved.html">Get involved</a>
          </div>
          <div class="footer-links" aria-label="Project information">
            <strong>Project information</strong>
            <a href="/login.html">Staff sign in</a>
            <a href="/impact.html#verification">How progress is verified</a>
          </div>
        </div>
        <div class="footer-bottom">
          <span>&copy; ${new Date().getFullYear()} Seminatum Farms &amp; Agro Services.</span>
          <span>Project period: 2027–2032</span>
        </div>
      </div>
    </footer>`;
}
