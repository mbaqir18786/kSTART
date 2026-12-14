import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

export default function Footer() {
  const footerRef = useRef(null);
  const explosionContainerRef = useRef(null);

  useEffect(() => {
    let hasExploded = false;
    const explosionContainer = explosionContainerRef.current;
    const footer = footerRef.current;

    const config = {
      gravity: 0.5,
      friction: 0.98,
      imageSize: 60,
      horizontalForce: 20,
      verticalForce: 15,
      rotationSpeed: 10,
    };

    const imageParticleCount = 10;
    const imagePaths = Array.from(
      { length: imageParticleCount },
      (_, i) => `${import.meta.env.BASE_URL}images/hero/img${i + 1}.jpg`
    );

    imagePaths.forEach((path) => {
      const img = new Image();
      img.src = path;
    });

    const createParticles = () => {
      if (!explosionContainer) return;
      explosionContainer.innerHTML = '';
      imagePaths.forEach((path) => {
        const particle = document.createElement('img');
        particle.src = path;
        particle.classList.add('explosion-particle-img');
        particle.style.width = `${config.imageSize}px`;
        explosionContainer.appendChild(particle);
      });
    };

    class Particle {
      constructor(element) {
        this.element = element;
        this.x = 0;
        this.y = 0;
        this.vx = (Math.random() - 0.5) * config.horizontalForce;
        this.vy = -config.verticalForce - Math.random() * 10;
        this.rotation = 0;
        this.rotationSpeed = (Math.random() - 0.5) * config.rotationSpeed;
      }

      update() {
        this.vy += config.gravity;
        this.vx *= config.friction;
        this.vy *= config.friction;
        this.rotationSpeed *= config.friction;
        this.x += this.vx;
        this.y += this.vy;
        this.rotation += this.rotationSpeed;
        this.element.style.transform = `translate(${this.x}px, ${this.y}px) rotate(${this.rotation}deg)`;
      }
    }

    const explode = () => {
      if (hasExploded || !explosionContainer) return;
      hasExploded = true;

      createParticles();
      const particleElements = explosionContainer.querySelectorAll('.explosion-particle-img');
      const particles = Array.from(particleElements).map(
        (element) => new Particle(element)
      );

      let animationId;
      const animate = () => {
        particles.forEach((particle) => particle.update());
        animationId = requestAnimationFrame(animate);
        if (
          particles.every(
            (particle) => particle.y > explosionContainer.offsetHeight / 2
          )
        ) {
          cancelAnimationFrame(animationId);
        }
      };
      animate();
    };

    const checkFooterPosition = () => {
      if (!footer || !explosionContainer) return;
      const footerRect = footer.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      
      if (footerRect.top > viewportHeight + 100) {
        hasExploded = false;
      }
      
      if (!hasExploded && footerRect.top <= viewportHeight + 250) {
        explode();
      }
    };

    let checkTimeout;
    const handleScroll = () => {
      clearTimeout(checkTimeout);
      checkTimeout = setTimeout(checkFooterPosition, 5);
    };

    const handleResize = () => {
      hasExploded = false;
    };

    window.addEventListener('scroll', handleScroll);
    window.addEventListener('resize', handleResize);

    createParticles();
    setTimeout(checkFooterPosition, 500);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      clearTimeout(checkTimeout);
    };
  }, []);

  return (
    <footer ref={footerRef}>
      <div className="footer-container">
        <div className="footer-symbols footer-symbols-1">
          <img src={`${import.meta.env.BASE_URL}images/global/s6.png`} alt="" />
          <img src={`${import.meta.env.BASE_URL}images/global/s6.png`} alt="" />
        </div>
        <div className="footer-symbols footer-symbols-2">
          <img src={`${import.meta.env.BASE_URL}images/global/s6.png`} alt="" />
          <img src={`${import.meta.env.BASE_URL}images/global/s6.png`} alt="" />
        </div>
        <div className="footer-header">
          <h1>KickStart</h1>
        </div>
        <div className="footer-row">
          <div className="footer-col alumni-cell-col">
            <div className="footer-queries-block">
              <p className="footer-queries-label">
                <svg className="footer-phone-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
                <span>IF ANY QUERIES, CONTACT:</span>
              </p>
              <div className="footer-queries-list">
                <a href="tel:+919172142389" className="footer-query-item">
                  <span className="query-name">Abhinay</span>
                  <span className="query-phone">+91 91721 42389</span>
                </a>
                <a href="tel:+919011359990" className="footer-query-item">
                  <span className="query-name">Rohan</span>
                  <span className="query-phone">+91 90113 59990</span>
                </a>
                <a href="tel:+918688984011" className="footer-query-item">
                  <span className="query-name">Leena</span>
                  <span className="query-phone">+91 86889 84011</span>
                </a>
              </div>
            </div>

            <div className="footer-social-block">
              <p className="footer-connect-label">CONNECT WITH US</p>
              <div className="footer-social-icons">
                <a
                  href="https://www.instagram.com/alumnicell_kjsce/"
                  target="_blank"
                  rel="noreferrer"
                  className="social-circle-btn"
                  aria-label="Instagram"
                  title="Instagram"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                  </svg>
                </a>
                <a
                  href="mailto:alumni@somaiya.edu"
                  className="social-circle-btn"
                  aria-label="Email Alumni Cell"
                  title="Email Alumni Cell"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                </a>
                <a
                  href="https://www.linkedin.com/company/alumni-cell-kjsce/"
                  target="_blank"
                  rel="noreferrer"
                  className="social-circle-btn"
                  aria-label="LinkedIn"
                  title="LinkedIn"
                >
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                  </svg>
                </a>
                <a
                  href="https://chat.whatsapp.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="social-circle-btn"
                  aria-label="WhatsApp"
                  title="WhatsApp"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                  </svg>
                </a>
              </div>
            </div>
          </div>
        </div>
        <div className="copyright-info">
          <p className="mn">© — KickStart // KJ Somaiya College of Engineering // 2026</p>
          <p className="mn"></p>
        </div>
        <div className="explosion-container" ref={explosionContainerRef}></div>
      </div>
    </footer>
  );
}
