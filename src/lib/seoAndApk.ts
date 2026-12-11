import type { UserRoleName } from './schoolLogic.ts';

export interface PortalSeoMeta {
  portal: UserRoleName | null;
  title: string;
  description: string;
  canonicalUrl: string;
  ogImageUrl: string;
  themeColor: string;
  manifestHref: string | null;
  appleTitle: string;
  keywords: string;
}

export interface SingleAppAndroidConfig {
  portal: UserRoleName;
  packageId: string;
  appName: string;
  shortName: string;
  description: string;
  route: string;
  appUrl: string;
  manifestUrl: string;
  iconUrl: string;
  maskableIconUrl: string;
  themeColor: string;
  backgroundColor: string;
  pwaBuilderUrl: string;
  twaManifest: Record<string, unknown>;
  buildCommands: string[];
}

export function normalizeBaseUrl(rawBaseUrl?: string | null): string {
  const trimmed = (rawBaseUrl || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^/\s]+/i.test(trimmed)) {
    return trimmed;
  }
  return 'http://localhost:3000';
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getPortalSeoMeta(portal: UserRoleName | null, rawBaseUrl?: string | null): PortalSeoMeta {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);

  if (portal === 'admin') {
    return {
      portal: 'admin',
      title: 'School OS | Administration Portal',
      description:
        'School OS administration portal for managing classes, student records, faculty access, fees, examinations, approvals, and organization settings.',
      canonicalUrl: `${baseUrl}/admin`,
      ogImageUrl: `${baseUrl}/pwa-admin-512x512.png`,
      themeColor: '#4f46e5',
      manifestHref: '/manifest-admin.webmanifest',
      appleTitle: 'School Admin',
      keywords:
        'School OS, school administration, student management, fee management, examinations, profile approvals',
    };
  }

  if (portal === 'faculty') {
    return {
      portal: 'faculty',
      title: 'School OS | Faculty Management Portal',
      description:
        'School OS faculty portal for assigned-class attendance, student records, fee verification, examination marks, homework, and profile updates.',
      canonicalUrl: `${baseUrl}/faculty`,
      ogImageUrl: `${baseUrl}/pwa-faculty-512x512.png`,
      themeColor: '#0d9488',
      manifestHref: '/manifest-faculty.webmanifest',
      appleTitle: 'Faculty App',
      keywords:
        'School OS, faculty portal, attendance, fee verification, exam marks, homework management',
    };
  }

  if (portal === 'parent') {
    return {
      portal: 'parent',
      title: 'School OS | Parent Management Portal',
      description:
        'School OS parent portal for linked-student attendance, fee payments, receipts, academic results, homework, and profile requests.',
      canonicalUrl: `${baseUrl}/parent`,
      ogImageUrl: `${baseUrl}/pwa-parent-512x512.png`,
      themeColor: '#ea580c',
      manifestHref: '/manifest-parent.webmanifest',
      appleTitle: 'Parents App',
      keywords:
        'School OS, parent portal, student attendance, fee payments, receipts, student report cards',
    };
  }

  return {
    portal: null,
    title: 'School OS — School Management System',
    description:
      'School OS provides administration, faculty, and parent portals for records, attendance, fees, examinations, and academic reporting.',
    canonicalUrl: `${baseUrl}/`,
    ogImageUrl: `${baseUrl}/pwa-512x512.png`,
    themeColor: '#4f46e5',
    manifestHref: null,
    appleTitle: 'School OS',
    keywords:
      'School OS, school management, admin portal, faculty portal, parent portal, attendance, fee management',
  };
}

export function buildSingleAppAndroidConfig(
  portal: UserRoleName,
  rawBaseUrl?: string | null,
): SingleAppAndroidConfig {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const parsed = new URL(baseUrl);

  const catalog: Record<
    UserRoleName,
    {
      packageId: string;
      appName: string;
      shortName: string;
      description: string;
      route: string;
      manifestPath: string;
      iconPath: string;
      themeColor: string;
      backgroundColor: string;
    }
  > = {
    admin: {
      packageId: 'com.schoolos.admin',
      appName: 'School OS Admin',
      shortName: 'School Admin',
      description:
        'Standalone School OS administration app for records, faculty, fees, examinations, and approvals.',
      route: '/admin',
      manifestPath: '/manifest-admin.webmanifest',
      iconPath: '/pwa-admin-512x512.png',
      themeColor: '#4f46e5',
      backgroundColor: '#f3efff',
    },
    faculty: {
      packageId: 'com.schoolos.faculty',
      appName: 'School OS Faculty',
      shortName: 'Faculty App',
      description:
        'Standalone School OS faculty app for attendance, payment verification, marks, and homework.',
      route: '/faculty',
      manifestPath: '/manifest-faculty.webmanifest',
      iconPath: '/pwa-faculty-512x512.png',
      themeColor: '#0d9488',
      backgroundColor: '#eefbf8',
    },
    parent: {
      packageId: 'com.schoolos.parent',
      appName: 'School OS Parent',
      shortName: 'Parents App',
      description:
        'Standalone School OS parent app for attendance, fee payments, receipts, and academic results.',
      route: '/parent',
      manifestPath: '/manifest-parent.webmanifest',
      iconPath: '/pwa-parent-512x512.png',
      themeColor: '#ea580c',
      backgroundColor: '#fff7ed',
    },
  };

  const entry = catalog[portal];
  const appUrl = `${baseUrl}${entry.route}`;
  const manifestUrl = `${baseUrl}${entry.manifestPath}`;
  const iconUrl = `${baseUrl}${entry.iconPath}`;
  const maskableIconUrl = `${baseUrl}/pwa-maskable-512x512.png`;

  const twaManifest: Record<string, unknown> = {
    packageId: entry.packageId,
    host: parsed.host,
    name: entry.appName,
    launcherName: entry.shortName,
    display: 'standalone',
    themeColor: entry.themeColor,
    themeColorDark: '#0f172a',
    navigationColor: entry.themeColor,
    navigationColorDark: '#0f172a',
    backgroundColor: entry.backgroundColor,
    enableNotifications: true,
    startUrl: entry.route,
    iconUrl,
    maskableIconUrl,
    splashScreenFadeOutDuration: 300,
    signingKey: {
      path: `./${portal}-release-key.keystore`,
      alias: `schoolos-${portal}`,
    },
    appVersionName: '1.0.0',
    appVersionCode: 1,
    shortcuts: [],
    generatorApp: 'schoolos-single-app-twa',
    webManifestUrl: manifestUrl,
    fallbackType: 'customtabs',
    orientation: 'portrait-primary',
    isolatedPortalOnly: portal,
  };

  return {
    portal,
    packageId: entry.packageId,
    appName: entry.appName,
    shortName: entry.shortName,
    description: entry.description,
    route: entry.route,
    appUrl,
    manifestUrl,
    iconUrl,
    maskableIconUrl,
    themeColor: entry.themeColor,
    backgroundColor: entry.backgroundColor,
    pwaBuilderUrl: `https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(appUrl)}`,
    twaManifest,
    buildCommands: [
      `npx @bubblewrap/cli init --manifest="${manifestUrl}"`,
      'npx @bubblewrap/cli build',
    ],
  };
}

export function buildRobotsTxt(rawBaseUrl?: string | null): string {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  return [
    '# School OS — Crawler & Search Index Rules',
    'User-agent: *',
    'Allow: /',
    'Allow: /admin',
    'Allow: /faculty',
    'Allow: /parent',
    'Disallow: /api/',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    `LLM-Manifest: ${baseUrl}/llm.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(rawBaseUrl?: string | null, lastmod = '2026-12-10'): string {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const safeLastmod = escapeXml(lastmod);
  const urls = [
    { loc: `${baseUrl}/`, changefreq: 'weekly', priority: '1.0' },
    { loc: `${baseUrl}/admin`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${baseUrl}/faculty`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${baseUrl}/parent`, changefreq: 'weekly', priority: '0.9' },
  ];

  const entries = urls
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${safeLastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

export function buildLlmXml(rawBaseUrl?: string | null, lastmod = '2026-12-10'): string {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const adminCfg = buildSingleAppAndroidConfig('admin', baseUrl);
  const facultyCfg = buildSingleAppAndroidConfig('faculty', baseUrl);
  const parentCfg = buildSingleAppAndroidConfig('parent', baseUrl);

  return `<?xml version="1.0" encoding="UTF-8"?>
<llm-site version="1.0" xml:lang="en">
  <metadata>
    <siteName>School OS</siteName>
    <tagline>Standalone School Management Applications for Admin, Faculty, and Parents</tagline>
    <baseUrl>${escapeXml(baseUrl)}</baseUrl>
    <currency code="INR" symbol="₹">Indian Rupee</currency>
    <lastUpdated>${escapeXml(lastmod)}</lastUpdated>
    <robotsUrl>${escapeXml(`${baseUrl}/robots.txt`)}</robotsUrl>
    <sitemapUrl>${escapeXml(`${baseUrl}/sitemap.xml`)}</sitemapUrl>
  </metadata>
  <summary>
    School OS provides three role-based standalone portals
    (School Admin App, School Faculty App, and School Parents App) with role-based access control,
    section-level faculty isolation, single-student parent login isolation, Indian Rupee (INR) UPI
    fee payments with screenshot and UTR verification, official receipts, attendance tracking,
    examinations, and Admin-approved profile correction requests.
  </summary>
  <applications>
    <application id="admin">
      <name>${escapeXml(adminCfg.appName)}</name>
      <url>${escapeXml(adminCfg.appUrl)}</url>
      <manifest>${escapeXml(adminCfg.manifestUrl)}</manifest>
      <androidPackageId>${escapeXml(adminCfg.packageId)}</androidPackageId>
      <audience>School Administrators and Principal</audience>
      <isolation>Standalone scope (/admin) authenticated via server-configured .env admin credentials.</isolation>
      <capabilities>
        <capability>Manage classes, sections, student admissions, and faculty credentials</capability>
        <capability>Configure school UPI ID and bank details for Indian Rupee (₹) fee collection</capability>
        <capability>Verify UPI fee payments, issue official receipts, and review fee analytics</capability>
        <capability>Approve or reject student/parent and faculty profile correction requests</capability>
        <capability>Publish examination schedules, announcements, and school-wide settings</capability>
      </capabilities>
    </application>
    <application id="faculty">
      <name>${escapeXml(facultyCfg.appName)}</name>
      <url>${escapeXml(facultyCfg.appUrl)}</url>
      <manifest>${escapeXml(facultyCfg.manifestUrl)}</manifest>
      <androidPackageId>${escapeXml(facultyCfg.packageId)}</androidPackageId>
      <audience>Assigned Class Teachers and Subject Faculty</audience>
      <isolation>Standalone scope (/faculty) restricted strictly to assigned class sections.</isolation>
      <capabilities>
        <capability>Mark daily student attendance and view section-only student rosters</capability>
        <capability>Verify parent-uploaded UPI payment screenshots and UTR references to issue official receipts</capability>
        <capability>Enter examination marks, publish homework, and submit profile edits for Admin approval</capability>
      </capabilities>
    </application>
    <application id="parent">
      <name>${escapeXml(parentCfg.appName)}</name>
      <url>${escapeXml(parentCfg.appUrl)}</url>
      <manifest>${escapeXml(parentCfg.manifestUrl)}</manifest>
      <androidPackageId>${escapeXml(parentCfg.packageId)}</androidPackageId>
      <audience>Parents and Students</audience>
      <isolation>Standalone scope (/parent) restricted strictly to the signed-in student record only.</isolation>
      <capabilities>
        <capability>View attendance summary, exam report cards, homework, and in-app notifications</capability>
        <capability>Pay school fees in Indian Rupees (₹) via 1-click UPI and upload screenshot + UTR for faculty verification</capability>
        <capability>Receive and print official verified fee receipts</capability>
        <capability>Submit student and parent profile correction requests for Admin approval</capability>
      </capabilities>
    </application>
  </applications>
</llm-site>
`;
}

export function buildJsonLdGraph(portal: UserRoleName | null, rawBaseUrl?: string | null): Record<string, unknown> {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const seo = getPortalSeoMeta(portal, baseUrl);

  const organization = {
    '@type': 'Organization',
    '@id': `${baseUrl}/#organization`,
    name: 'School OS',
    url: `${baseUrl}/`,
    logo: `${baseUrl}/pwa-512x512.png`,
    description:
      'School OS is a school management platform with administration, faculty, and parent portals.',
  };

  if (portal) {
    const cfg = buildSingleAppAndroidConfig(portal, baseUrl);
    return {
      '@context': 'https://schema.org',
      '@graph': [
        organization,
        {
          '@type': 'SoftwareApplication',
          '@id': `${cfg.appUrl}#app`,
          name: cfg.appName,
          url: cfg.appUrl,
          image: cfg.iconUrl,
          description: seo.description,
          applicationCategory: 'EducationalApplication',
          operatingSystem: 'Android, iOS, Web',
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'INR',
          },
          publisher: {
            '@id': `${baseUrl}/#organization`,
          },
        },
      ],
    };
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization,
      {
        '@type': 'WebSite',
        '@id': `${baseUrl}/#website`,
        name: 'School OS',
        url: `${baseUrl}/`,
        description: seo.description,
        publisher: {
          '@id': `${baseUrl}/#organization`,
        },
      },
      ...(['admin', 'faculty', 'parent'] as const).map((role) => {
        const cfg = buildSingleAppAndroidConfig(role, baseUrl);
        return {
          '@type': 'SoftwareApplication',
          name: cfg.appName,
          url: cfg.appUrl,
          image: cfg.iconUrl,
          applicationCategory: 'EducationalApplication',
          operatingSystem: 'Android, iOS, Web',
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'INR',
          },
        };
      }),
    ],
  };
}

/**
 * Rewrites index.html head tags per route so search engines, social link previews,
 * and Android WebAPK installers see exact isolated metadata and manifest on first byte.
 */
export function injectRouteSeoAndManifest(
  html: string,
  portal: UserRoleName | null,
  rawBaseUrl?: string | null,
): string {
  const seo = getPortalSeoMeta(portal, rawBaseUrl);
  const jsonLd = JSON.stringify(buildJsonLdGraph(portal, rawBaseUrl)).replace(/</g, '\\u003c');

  const manifestTag = seo.manifestHref
    ? `    <link rel="manifest" href="${escapeHtmlAttr(seo.manifestHref)}" />`
    : '';

  const injectedBlock = [
    `    <title>${escapeHtmlAttr(seo.title)}</title>`,
    `    <meta name="description" content="${escapeHtmlAttr(seo.description)}" />`,
    `    <meta name="keywords" content="${escapeHtmlAttr(seo.keywords)}" />`,
    `    <meta name="robots" content="index, follow" />`,
    `    <link rel="canonical" href="${escapeHtmlAttr(seo.canonicalUrl)}" />`,
    `    <meta property="og:site_name" content="School OS" />`,
    `    <meta property="og:type" content="website" />`,
    `    <meta property="og:url" content="${escapeHtmlAttr(seo.canonicalUrl)}" />`,
    `    <meta property="og:title" content="${escapeHtmlAttr(seo.title)}" />`,
    `    <meta property="og:description" content="${escapeHtmlAttr(seo.description)}" />`,
    `    <meta property="og:image" content="${escapeHtmlAttr(seo.ogImageUrl)}" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeHtmlAttr(seo.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtmlAttr(seo.description)}" />`,
    `    <meta name="twitter:image" content="${escapeHtmlAttr(seo.ogImageUrl)}" />`,
    `    <meta name="theme-color" content="${escapeHtmlAttr(seo.themeColor)}" />`,
    `    <meta name="apple-mobile-web-app-title" content="${escapeHtmlAttr(seo.appleTitle)}" />`,
    manifestTag,
    `    <script type="application/ld+json">${jsonLd}</script>`,
  ]
    .filter(Boolean)
    .join('\n');

  const seoStartMarker = '<!-- SEO_HEAD_START -->';
  const seoEndMarker = '<!-- SEO_HEAD_END -->';

  if (html.includes(seoStartMarker) && html.includes(seoEndMarker)) {
    const startIdx = html.indexOf(seoStartMarker);
    const endIdx = html.indexOf(seoEndMarker) + seoEndMarker.length;
    return `${html.slice(0, startIdx)}${seoStartMarker}\n${injectedBlock}\n    ${seoEndMarker}${html.slice(endIdx)}`;
  }

  return html.replace('</head>', `${injectedBlock}\n  </head>`);
}
