import fs from 'fs';

const API_KEY = process.env.GEMINI_API_KEY;
const PAUTAS_PATH = './blog/pautas.json';
const TEMPLATE_PATH = './blog/template-post.html';
const DOMAIN = 'https://izhairconcept.com.br';
const MODELOS_FALLBACK = [
  'gemini-3.6-flash',
  'gemini-3-flash-preview',
  'gemini-flash-latest'
];

function esperar(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function sanitizarSlug(texto) {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatarDataBR(dataIso) {
  const [ano, mes, dia] = dataIso.split('-');
  return `${dia}/${mes}/${ano}`;
}

function montarFaqSchema(faqs) {
  if (!Array.isArray(faqs) || faqs.length === 0) return '';
  return JSON.stringify({
    "@type": "FAQPage",
    "mainEntity": faqs.map(item => ({
      "@type": "Question",
      "name": item.pergunta,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": item.resposta
      }
    }))
  });
}

async function chamarGemini(prompt) {
  let ultimoErro = '';

  for (let rodada = 1; rodada <= 2; rodada++) {
    for (const modelo of MODELOS_FALLBACK) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: 'application/json' }
            })
          }
        );

        if (response.ok) {
          const data = await response.json();
          if (data.candidates && data.candidates[0]?.content?.parts?.[0]?.text) {
            console.log(`Gerado com sucesso usando ${modelo} (rodada ${rodada}).`);
            return JSON.parse(data.candidates[0].content.parts[0].text);
          }
          ultimoErro = 'Resposta sem conteúdo válido.';
        } else {
          ultimoErro = `HTTP ${response.status} em ${modelo}`;
        }
      } catch (erroRede) {
        ultimoErro = `${erroRede.message} em ${modelo}`;
      }

      console.warn(`Modelo ${modelo} indisponível (${ultimoErro}). Tentando próximo modelo...`);
      await esperar(4000);
    }

    if (rodada < 2) {
      console.log('Todos os modelos em pico. Aguardando 15 segundos antes de nova rodada...');
      await esperar(15000);
    }
  }

  throw new Error(`Falha após tentar todos os modelos de reserva: ${ultimoErro}`);
}

async function gerarNovaPautaInedita(pautasExistentes) {
  const historicoTitulos = pautasExistentes
    .map(p => `- ${p.titulo || p.tema}`)
    .join('\n');

  const proximoId = pautasExistentes.length > 0
    ? Math.max(...pautasExistentes.map(p => p.id || 0)) + 1
    : 1;

  const promptPauta = `
Você é o editor-chefe de conteúdo do salão boutique "Iz Hair Concept" (Belo Horizonte - MG).
Todos os temas planejados anteriormente já foram publicados. Crie UMA nova pauta editorial inédita, sofisticada e útil.

Serviços permitidos: cuidados capilares, tricologia, coloração, mechas, loiros, morena iluminada, hidratação, nutrição, reconstrução, acidificação, progressiva sem formol, corte, escova, maquiagem profissional, manicure, pedicure, esmaltação em gel, blindagem, alongamento de unhas e spa dos pés.
PROIBIDO: Nunca gere temas sobre Dia da Noiva exclusivo ou design de sobrancelhas.
NATURALIDADE EDITORIAL: Escreva como uma revista de beleza de alto padrão. Evite forçar "em BH" ou "no Funcionários" no tema; só mencione Belo Horizonte se houver um motivo real e orgânico (como clima seco, estação do ano ou estilo de vida urbano).

Artigos JÁ PUBLICADOS (NÃO repita estes temas nem variações parecidas):
${historicoTitulos || 'Nenhum artigo publicado ainda.'}

Responda EXCLUSIVAMENTE com um JSON válido neste formato:
{
  "tema": "Título editorial natural e sofisticado",
  "keyword": "palavra-chave principal do serviço com 2 a 4 palavras sem acentos"
}
`;

  const novaIdeia = await chamarGemini(promptPauta);

  return {
    id: proximoId,
    status: 'pendente',
    tema: novaIdeia.tema,
    keyword: novaIdeia.keyword
  };
}

async function gerarArtigo(pauta) {
  const promptArtigo = `
Você é a redatora-chefe do salão boutique "Iz Hair Concept", localizado na Rua Piauí, 1285, bairro Funcionários, Belo Horizonte - MG (próximo à Savassi).
Escreva um artigo editorial sofisticado, técnico e acolhedor sobre: "${pauta.tema}".
Foco temático: "${pauta.keyword}".

Regras obrigatórias de estilo, SEO e GEO:
1. TÍTULO NATURAL E EDITORIAL: O campo "titulo" deve soar como uma matéria de revista de beleza, nunca como um robô de SEO. Só inclua "BH" ou "Belo Horizonte" no título se o tema depender disso de forma inteligente (ex: clima seco da cidade); caso contrário, mantenha o título 100% limpo e elegante.
2. CONTEXTO LOCAL ORGÂNICO: Insira a localização (Belo Horizonte, Funcionários/Savassi e o Iz Hair Concept) na "meta_description" e de forma sutil e natural dentro do artigo, sem repetições forçadas.
3. Crie um "resumo_direto" de 2 a 3 frases respondendo objetivamente à dúvida principal do tema.
4. Estruture o "conteudo_html" usando apenas tags <h2>, <h3>, <p>, <ul>, <li> e <strong>.
5. Inclua 3 perguntas e respostas reais no array "faqs" para gerar Schema FAQPage.
6. Nunca invente promoções ou preços não informados.

Responda EXCLUSIVAMENTE com um JSON válido neste formato:
{
  "titulo": "Título editorial elegante com até 65 caracteres",
  "slug": "url-amigavel-limpa-sem-acentos",
  "meta_description": "Descrição elegante de até 155 caracteres mencionando o Iz Hair Concept no Funcionários, BH",
  "resumo_direto": "Resposta direta e objetiva em 40-60 palavras",
  "conteudo_html": "<h2>...</h2><p>...</p>",
  "faqs": [
    { "pergunta": "...", "resposta": "..." }
  ]
}
`;

  return await chamarGemini(promptArtigo);
}

function escolherPaginaServico(slugOuTexto) {
  const s = String(slugOuTexto || '').toLowerCase();
  if (/(loiro|mecha|platinad)/.test(s)) {
    return { href: '/mechas-loiros-bh/', label: 'Conheça nosso serviço de Mechas e Loiros Saudáveis no Funcionários, BH' };
  }
  if (/(morena|iluminada|balayage)/.test(s)) {
    return { href: '/morena-iluminada-bh/', label: 'Conheça nosso serviço de Morena Iluminada no Funcionários, BH' };
  }
  if (/(unha|manicure|esmalta|blindagem|fibra|pedicure|podologia|spa-dos-pes)/.test(s)) {
    return { href: '/unhas-em-gel-bh/', label: 'Conheça nossos serviços de Unhas em Gel, Blindagem e Spa dos Pés em BH' };
  }
  if (/(maquiagem|make)/.test(s)) {
    return { href: '/maquiagem-bh/', label: 'Conheça nosso serviço de Maquiagem Profissional no Funcionários, BH' };
  }
  return { href: '/tricologia-bh/', label: 'Conheça nossa Avaliação Tricológica e Tratamentos Capilares em BH' };
}

function montarPostsRelacionados(pautas, slugAtual) {
  const outros = pautas
    .filter(p => p.status === 'publicado' && p.slug && p.slug !== slugAtual)
    .sort((a, b) => new Date(b.data) - new Date(a.data))
    .slice(0, 3);
  if (outros.length === 0) return '';
  const servico = escolherPaginaServico(slugAtual);
  const itens = outros
    .map(p => `        <li><a href="/blog/${p.slug}.html">${p.titulo} →</a></li>`)
    .join('\n');
  return `<section class="relacionados" aria-label="Artigos relacionados">
      <h2>Continue lendo no Blog</h2>
      <ul>
        <li><a href="${servico.href}">${servico.label} →</a></li>
${itens}
      </ul>
    </section>`;
}

function limparArquivosAntigos(pautas) {
  const arquivosPermitidos = new Set([
    'index.html',
    'template-post.html',
    'pautas.json',
    ...pautas
      .filter(p => p.status === 'publicado' && p.slug)
      .map(p => `${p.slug}.html`)
  ]);

  const arquivosNaPasta = fs.readdirSync('./blog');
  for (const arquivo of arquivosNaPasta) {
    if (arquivo.endsWith('.html') && !arquivosPermitidos.has(arquivo)) {
      fs.unlinkSync(`./blog/${arquivo}`);
      console.log(`Arquivo antigo removido: ./blog/${arquivo}`);
    }
  }
}

function atualizarIndiceESitemap(pautas) {
  const publicados = pautas
    .filter(p => p.status === 'publicado')
    .sort((a, b) => new Date(b.data) - new Date(a.data));

  const cardsHtml = publicados.map(post => `
    <article class="post-card">
      <time datetime="${post.data}">${formatarDataBR(post.data)}</time>
      <h2><a href="/blog/${post.slug}.html">${post.titulo}</a></h2>
      <p>${post.resumo || ''}</p>
      <a href="/blog/${post.slug}.html" class="ler-mais">Ler guia completo →</a>
    </article>
  `).join('\n');

  const indexHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="icon" type="image/png" href="/favicon.png?v=2">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <title>Blog de Cuidados Capilares, Loiros e Tricologia | IZ Hair Concept BH</title>
  <meta name="description" content="Guias de mechas, loiros, tricologia, tratamentos capilares, maquiagem e unhas em gel por Izabella Miranda no IZ Hair Concept — Funcionários, BH.">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <link rel="canonical" href="${DOMAIN}/blog/">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${DOMAIN}/blog/">
  <meta property="og:title" content="Blog IZ Hair Concept | Cuidados Capilares, Mechas e Tricologia em BH">
  <meta property="og:description" content="Guias práticos preparados por Izabella Miranda e equipe no bairro Funcionários, Belo Horizonte.">
  <meta property="og:image" content="${DOMAIN}/images/og-image.jpg">
  <meta property="og:locale" content="pt_BR">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${DOMAIN}/images/og-image.jpg">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Blog",
    "name": "Blog IZ Hair Concept",
    "url": "${DOMAIN}/blog/",
    "description": "Guias práticos de mechas, loiros, tricologia, tratamentos capilares e unhas em Belo Horizonte.",
    "inLanguage": "pt-BR",
    "publisher": {
      "@type": ["BeautySalon", "HairSalon"],
      "@id": "${DOMAIN}/#salon",
      "name": "IZ Hair Concept by Izabella Miranda",
      "url": "${DOMAIN}/",
      "logo": {
        "@type": "ImageObject",
        "url": "${DOMAIN}/images/logo-iz-hair.png"
      },
      "telephone": "+55-31-99255-5714",
      "priceRange": "$$",
      "address": {
        "@type": "PostalAddress",
        "streetAddress": "Rua Piauí, 1285 - Funcionários",
        "addressLocality": "Belo Horizonte",
        "addressRegion": "MG",
        "postalCode": "30150-323",
        "addressCountry": "BR"
      },
      "areaServed": [
        { "@type": "Place", "name": "Funcionários, Belo Horizonte - MG" },
        { "@type": "Place", "name": "Savassi, Belo Horizonte - MG" },
        { "@type": "Place", "name": "Lourdes, Belo Horizonte - MG" },
        { "@type": "Place", "name": "Serra, Belo Horizonte - MG" },
        { "@type": "City", "name": "Belo Horizonte" }
      ],
      "openingHoursSpecification": [
        {
          "@type": "OpeningHoursSpecification",
          "dayOfWeek": ["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
          "opens": "09:00",
          "closes": "19:00"
        }
      ]
    }
  }
  </script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=Jost:wght@300;400;500;600&display=swap" rel="stylesheet">

  <!-- Google Tag / GA4 + Google Ads -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-ZLC9N89TR8"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-ZLC9N89TR8');
    gtag('config', 'AW-18556249023');
  </script>

  <style>
    :root {
      --gold: #C9A96E;
      --gold-light: #E8D5B0;
      --gold-dark: #A07840;
      --cream: #FAF7F2;
      --warm-white: #F5F0E8;
      --charcoal: #1A1714;
      --mid: #3D3530;
      --muted: #8A7D72;
      --border: rgba(201,169,110,0.25);
      --ff-display: 'Cormorant Garamond', Georgia, serif;
      --ff-body: 'Jost', sans-serif;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      background-color: var(--charcoal);
      color: var(--cream);
      font-family: var(--ff-body);
      line-height: 1.7;
      font-weight: 300;
    }

    .topbar {
      border-bottom: 1px solid var(--border);
      padding: 1.5rem 5%;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 1rem;
    }

    .brand {
      text-decoration: none;
      color: var(--gold);
      font-family: var(--ff-display);
      font-size: 1.9rem;
      letter-spacing: 0.15em;
      font-weight: 600;
      line-height: 1;
    }

    .brand span {
      display: block;
      font-family: var(--ff-body);
      font-size: 0.6rem;
      letter-spacing: 0.28em;
      color: var(--muted);
      margin-top: 4px;
    }

    .topbar a.voltar {
      color: var(--warm-white);
      text-decoration: none;
      font-size: 0.8rem;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      transition: color 0.3s;
    }

    .topbar a.voltar:hover { color: var(--gold); }

    .hero-blog {
      text-align: center;
      padding: 3.5rem 1.5rem 2.5rem;
      max-width: 760px;
      margin: 0 auto;
    }

    .hero-blog h1 {
      font-family: var(--ff-display);
      font-size: clamp(2.3rem, 5vw, 3.2rem);
      color: var(--gold);
      font-weight: 600;
      margin-bottom: 0.75rem;
    }

    .hero-blog p {
      color: var(--muted);
      font-size: 1rem;
    }

    .lista-posts {
      max-width: 960px;
      margin: 1rem auto 4rem;
      padding: 0 1.5rem;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
      gap: 1.75rem;
    }

    .post-card {
      background-color: rgba(61, 53, 48, 0.3);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 1.75rem;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      transition: transform 0.25s, border-color 0.25s;
    }

    .post-card:hover {
      transform: translateY(-4px);
      border-color: var(--gold);
    }

    .post-card time {
      color: var(--gold);
      font-size: 0.75rem;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      margin-bottom: 0.6rem;
      display: block;
    }

    .post-card h2 {
      font-family: var(--ff-display);
      font-size: 1.6rem;
      line-height: 1.25;
      margin-bottom: 0.85rem;
      font-weight: 600;
    }

    .post-card h2 a {
      color: var(--cream);
      text-decoration: none;
      transition: color 0.3s;
    }

    .post-card h2 a:hover { color: var(--gold-light); }

    .post-card p {
      color: var(--muted);
      font-size: 0.9rem;
      margin-bottom: 1.4rem;
    }

    .ler-mais {
      color: var(--gold);
      text-decoration: none;
      font-size: 0.8rem;
      font-weight: 500;
      letter-spacing: 0.12em;
      text-transform: uppercase;
    }

    .ler-mais:hover { color: var(--gold-light); }

    footer {
      border-top: 1px solid var(--border);
      text-align: center;
      padding: 2rem 1rem;
      color: var(--muted);
      font-size: 0.8rem;
    }
  </style>
</head>
<body>
  <div class="topbar">
    <a href="/" class="brand">IZ<span>HAIR CONCEPT • BY IZABELLA MIRANDA</span></a>
    <a href="/" class="voltar">← Voltar para o site</a>
  </div>

  <header class="hero-blog">
    <h1>Blog Iz Hair Concept</h1>
    <p>Guias práticos de beleza, cuidados capilares e bem-estar no bairro Funcionários, Belo Horizonte.</p>
  </header>

  <main class="lista-posts">
    ${cardsHtml || '<p>Em breve novos artigos.</p>'}
  </main>

  <footer>
    <p>Iz Hair Concept — Rua Piauí, 1285, Funcionários, Belo Horizonte - MG</p>
  </footer>
</body>
</html>`;

  fs.writeFileSync('./blog/index.html', indexHtml, 'utf-8');
  console.log('blog/index.html atualizado.');

  const dataHoje = new Date().toISOString().split('T')[0];

  const paginasFixas = [
    { loc: `${DOMAIN}/`, lastmod: dataHoje, priority: '1.0' },
    { loc: `${DOMAIN}/mechas-loiros-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/morena-iluminada-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/tricologia-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/maquiagem-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/unhas-em-gel-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/blog/`, lastmod: dataHoje, priority: '0.8' }
  ];

  const urlsArtigos = publicados.map(post => ({
    loc: `${DOMAIN}/blog/${post.slug}.html`,
    lastmod: post.data,
    priority: '0.7'
  }));

  const todasUrls = [...paginasFixas, ...urlsArtigos];

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${todasUrls.map(u => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>`;

  fs.writeFileSync('./sitemap.xml', sitemapXml, 'utf-8');
  console.log(`sitemap.xml atualizado com ${todasUrls.length} URLs.`);
}

async function main() {
  try {
    if (!fs.existsSync(PAUTAS_PATH) || !fs.existsSync(TEMPLATE_PATH)) {
      throw new Error('Arquivos blog/pautas.json ou blog/template-post.html não encontrados.');
    }

    const pautas = JSON.parse(fs.readFileSync(PAUTAS_PATH, 'utf-8'));

    if (process.argv.includes('--rebuild-index')) {
      limparArquivosAntigos(pautas);
      atualizarIndiceESitemap(pautas);
      console.log('Índice e sitemap reconstruídos com sucesso!');
      return;
    }

    if (!API_KEY) {
      throw new Error('A variável de ambiente GEMINI_API_KEY não está definida.');
    }
    let proxima = pautas.find(p => p.status === 'pendente');

    if (!proxima) {
      console.log('Fila inicial concluída. Gerando nova pauta inédita via Gemini...');
      proxima = await gerarNovaPautaInedita(pautas);
      pautas.push(proxima);
      console.log(`Nova pauta criada (#${proxima.id}): "${proxima.tema}"`);
    }

    console.log(`Gerando artigo para pauta #${proxima.id}: "${proxima.tema}"...`);
    const artigo = await gerarArtigo(proxima);
    const slugFinal = sanitizarSlug(artigo.slug || proxima.keyword);
    const dataIso = new Date().toISOString().split('T')[0];

    let html = fs.readFileSync(TEMPLATE_PATH, 'utf-8');
    const faqSchema = montarFaqSchema(artigo.faqs);

    html = html
      .replaceAll('{{TITULO}}', artigo.titulo)
      .replaceAll('{{META_DESCRIPTION}}', artigo.meta_description)
      .replaceAll('{{SLUG}}', slugFinal)
      .replaceAll('{{DATA_ISO}}', dataIso)
      .replaceAll('{{RESUMO_DIRETO}}', artigo.resumo_direto)
      .replaceAll('{{CONTEUDO_HTML}}', artigo.conteudo_html)
      .replaceAll('{{SCHEMA_FAQ}}', faqSchema)
      .replaceAll('{{POSTS_RELACIONADOS}}', montarPostsRelacionados(pautas, slugFinal));

    const caminhoArtigo = `./blog/${slugFinal}.html`;
    fs.writeFileSync(caminhoArtigo, html, 'utf-8');
    console.log(`Artigo salvo em: ${caminhoArtigo}`);

    proxima.status = 'publicado';
    proxima.slug = slugFinal;
    proxima.titulo = artigo.titulo;
    proxima.resumo = artigo.resumo_direto;
    proxima.data = dataIso;
    fs.writeFileSync(PAUTAS_PATH, JSON.stringify(pautas, null, 2), 'utf-8');

    limparArquivosAntigos(pautas);
    atualizarIndiceESitemap(pautas);
    console.log('Processo concluído com sucesso!');
  } catch (erro) {
    console.error('Falha na execução do gerador:', erro.message);
    process.exit(1);
  }
}

main();
