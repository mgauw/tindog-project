const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

if (!reducedMotion.matches && "IntersectionObserver" in window && "animate" in Element.prototype) {
  // Keep content visible by default, including when JavaScript is disabled.
  const observer = new IntersectionObserver((entries) => {
    let delay = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;

      const item = entry.target;
      observer.unobserve(item);
      if (reducedMotion.matches || item.matches(":focus-within")) continue;

      item.animate(
        [
          { opacity: 0, transform: "translateY(16px)" },
          { opacity: 1, transform: "translateY(0)" }
        ],
        { duration: 500, delay, easing: "cubic-bezier(.2, .7, .3, 1)", fill: "backwards" }
      );
      delay = Math.min(delay + 75, 150);
    }
  });

  document.querySelectorAll(
    "#features .col, #testimonial .container, #testimonial .d-flex, #pricing .pricing-header, #pricing .col"
  ).forEach((item) => observer.observe(item));
}
