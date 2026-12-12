import { buildIdCardQrImageUrl, buildIdCardVerificationUrl, formatIdCardFilename, type IdCardHolder, type IdCardTemplate } from './idCardLogic';

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

export function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawImageCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const scale = Math.max(width / image.width, height / image.height);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  ctx.drawImage(image, (image.width - sourceWidth) / 2, (image.height - sourceHeight) / 2, sourceWidth, sourceHeight, x, y, width, height);
}

export function drawImageContain(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const scale = Math.min(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

export async function drawQrOnCanvas(ctx: CanvasRenderingContext2D, payload: string, x: number, y: number, size: number, color: string) {
  const frame = size + 28;
  drawRoundedRect(ctx, x - 14, y - 14, frame, frame, 18, '#ffffff');
  const image = new Image();
  image.crossOrigin = 'anonymous';
  const qrUrl = buildIdCardQrImageUrl(payload, Math.max(512, size * 4), color);
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('Could not load the ID verification QR code for PNG export.'));
    image.src = qrUrl;
  });
  ctx.drawImage(image, x, y, size, size);
}

function initials(name: string) {
  return name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
}

export async function exportDigitalIdCardPng(template: IdCardTemplate, card: IdCardHolder, side: 'front' | 'back') {
  const portrait = template.orientation !== 'landscape';
  const canvas = document.createElement('canvas');
  canvas.width = portrait ? 980 : 1560;
  canvas.height = portrait ? 1560 : 980;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PNG export is unavailable in this browser.');

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, canvas.width, canvas.height, 46);
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (template.backgroundImageUrl) {
    const background = await loadImage(template.backgroundImageUrl);
    if (background) drawImageCover(ctx, background, 0, 0, canvas.width, canvas.height);
  }
  ctx.fillStyle = side === 'back' ? 'rgba(255,255,255,.90)' : 'rgba(255,255,255,.68)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const gradient = ctx.createLinearGradient(0, 0, canvas.width, 420);
  gradient.addColorStop(0, template.primaryColor);
  gradient.addColorStop(0.18, template.primaryColor);
  gradient.addColorStop(1, template.secondaryColor);
  const payload = buildIdCardVerificationUrl(card, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');

  if (side === 'back') {
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, 330);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 42px Arial';
    ctx.fillText(template.schoolTitle.toUpperCase(), canvas.width / 2, 155);
    ctx.font = 'bold 24px Arial';
    ctx.fillText('OFFICIAL IDENTITY VERIFICATION & EMERGENCY INFORMATION', canvas.width / 2, 230);

    ctx.textAlign = 'left';
    if (template.fieldConfig.showAddress) {
      ctx.fillStyle = template.primaryColor;
      ctx.font = 'bold 30px Arial';
      ctx.fillText('RESIDENTIAL ADDRESS', 95, 430);
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 34px Arial';
      ctx.fillText(card.address || 'Address not provided', 95, 485, canvas.width - 190);
    }
    ctx.fillStyle = template.primaryColor;
    ctx.font = 'bold 30px Arial';
    ctx.fillText('INSTRUCTIONS & TERMS', 95, 585);
    template.backInstructions.slice(0, 6).forEach((instruction, index) => {
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 31px Arial';
      ctx.fillText(`${index + 1}.`, 95, 670 + index * 78);
      ctx.font = '30px Arial';
      ctx.fillText(instruction, 150, 670 + index * 78, canvas.width - 245);
    });

    await drawQrOnCanvas(ctx, payload, canvas.width / 2 - 110, 1210, 220, template.primaryColor);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 27px Arial';
    ctx.fillText(template.schoolAddress || template.schoolTitle, canvas.width / 2, 1480);
    ctx.fillStyle = template.primaryColor;
    ctx.font = 'bold 25px Arial';
    ctx.fillText(`SCHOOL HELPLINE: ${template.helplinePhone || '—'}   •   ID: ${card.idCode}`, canvas.width / 2, 1530);
  } else if (!portrait) {
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, 250);
    ctx.fillStyle = template.accentColor;
    ctx.fillRect(0, 240, canvas.width, 18);
    if (template.logoUrl) {
      const logo = await loadImage(template.logoUrl);
      if (logo) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(65, 55, 140, 140, 32);
        ctx.clip();
        drawImageCover(ctx, logo, 65, 55, 140, 140);
        ctx.restore();
      }
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px Arial';
    ctx.fillText(template.schoolTitle.toUpperCase(), 240, 145);
    ctx.font = '26px Arial';
    ctx.fillText(template.schoolSubtitle.toUpperCase(), 240, 195);
    drawRoundedRect(ctx, 1090, 90, 390, 95, 48, template.accentColor);
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px Arial';
    ctx.fillText(template.cardTitle, 1285, 150);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(95, 325, 350, 430, 44);
    ctx.clip();
    if (card.photoUrl) {
      const photo = await loadImage(card.photoUrl);
      if (photo) drawImageContain(ctx, photo, 95, 325, 350, 430);
    } else {
      ctx.fillStyle = '#eef2ff';
      ctx.fillRect(95, 325, 350, 430);
      ctx.fillStyle = template.primaryColor;
      ctx.textAlign = 'center';
      ctx.font = 'bold 90px Arial';
      ctx.fillText(initials(card.fullName), 270, 565);
    }
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 50px Arial';
    ctx.fillText(card.fullName, 500, 390);
    drawRoundedRect(ctx, 500, 430, 400, 70, 18, '#eef2ff');
    ctx.fillStyle = template.primaryColor;
    ctx.font = 'bold 32px monospace';
    ctx.fillText(card.idCode, 530, 478);
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 30px Arial';
    ctx.fillText(template.cardType === 'faculty' ? `${card.designation || 'Faculty'} · ${card.department || 'Department'}` : `Class ${card.className || '—'} · Section ${card.sectionName || '—'}`, 500, 560);
    ctx.fillStyle = '#64748b';
    ctx.font = '26px Arial';
    ctx.fillText(template.cardType === 'faculty' ? `Qualification: ${card.qualification || '—'}` : `Roll No: ${card.rollNumber ?? '—'} · Adm: ${card.admissionNumber || card.idCode}`, 500, 610);
    if (template.fieldConfig.showQrCode) await drawQrOnCanvas(ctx, payload, 1260, 330, 230, template.primaryColor);

    ctx.fillStyle = template.primaryColor;
    ctx.fillRect(0, 880, canvas.width, 100);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = 'bold 28px Arial';
    ctx.fillText(`VALID UPTO: ${template.validUntil}`, 70, 940);
    ctx.textAlign = 'right';
    ctx.font = '28px monospace';
    ctx.fillText(`HELPLINE: ${template.helplinePhone}`, canvas.width - 70, 940);
  } else {
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, 420);
    ctx.fillStyle = template.accentColor;
    ctx.fillRect(0, 410, canvas.width, 12);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 44px Arial';
    ctx.fillText(template.schoolTitle.toUpperCase(), canvas.width / 2, 145);
    ctx.font = 'bold 22px Arial';
    ctx.fillText(template.schoolSubtitle.toUpperCase(), canvas.width / 2, 195);
    drawRoundedRect(ctx, 230, 260, 520, 84, 42, template.accentColor);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px Arial';
    ctx.fillText(template.cardTitle, canvas.width / 2, 313);

    ctx.beginPath();
    ctx.arc(490, 530, 155, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 16;
    ctx.strokeStyle = template.secondaryColor;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(490, 530, 139, 0, Math.PI * 2);
    ctx.clip();
    if (card.photoUrl) {
      const photo = await loadImage(card.photoUrl);
      if (photo) drawImageCover(ctx, photo, 351, 357, 278, 278);
    } else {
      ctx.fillStyle = '#eef2ff';
      ctx.fillRect(351, 357, 278, 278);
      ctx.fillStyle = template.primaryColor;
      ctx.font = 'bold 92px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(initials(card.fullName), 490, 521);
    }
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 50px Arial';
    ctx.fillText(card.fullName, canvas.width / 2, 710);
    drawRoundedRect(ctx, 340, 740, 300, 64, 18, '#eef2ff');
    ctx.fillStyle = template.primaryColor;
    ctx.font = 'bold 32px monospace';
    ctx.fillText(card.idCode, canvas.width / 2, 784);
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 26px Arial';
    ctx.fillText(template.cardType === 'faculty' ? `${card.designation || 'Faculty'} · ${card.department || 'Department'}` : `Class ${card.className || '—'} · Section ${card.sectionName || '—'}`, canvas.width / 2, 850);
    ctx.fillStyle = '#64748b';
    ctx.font = '24px Arial';
    ctx.fillText(template.cardType === 'faculty' ? `Qualification: ${card.qualification || '—'}` : `Roll No: ${card.rollNumber ?? '—'} · Adm: ${card.admissionNumber || card.idCode}`, canvas.width / 2, 890);

    drawRoundedRect(ctx, 70, 950, 840, 310, 36, 'rgba(248,250,252,.95)');
    ctx.textAlign = 'left';
    const labels = [
      template.fieldConfig.showParentOrDepartment ? [template.cardType === 'faculty' ? 'QUALIFICATION' : 'PARENT / GUARDIAN', template.cardType === 'faculty' ? card.qualification || '—' : card.parentName || '—', 110, 1020] : null,
      template.fieldConfig.showDob ? [template.cardType === 'faculty' ? 'JOINING DATE' : 'DATE OF BIRTH', template.cardType === 'faculty' ? card.joiningDate || '—' : card.dateOfBirth || '—', 540, 1020] : null,
      template.fieldConfig.showBloodGroup ? ['BLOOD GROUP', card.bloodGroup || '—', 110, 1120] : null,
      template.fieldConfig.showEmergencyContact ? ['EMERGENCY NO.', card.emergencyContact || card.parentMobile || '—', 540, 1120] : null,
      ['ACADEMIC SESSION', template.academicSession, 110, 1220],
    ].filter(Boolean) as string[][];
    labels.forEach((item) => {
      const [label, value, x, y] = item;
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 20px Arial';
      ctx.fillText(label, Number(x), Number(y));
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 28px Arial';
      ctx.fillText(value, Number(x), Number(y) + 42);
    });

    if (template.fieldConfig.showSignature) {
      if (template.signatureImageUrl) {
        const signature = await loadImage(template.signatureImageUrl);
        if (signature) ctx.drawImage(signature, 110, 1300, 300, 110);
      } else {
        ctx.fillStyle = template.primaryColor;
        ctx.font = 'italic 34px Georgia';
        ctx.fillText(template.principalName, 110, 1360);
        ctx.strokeStyle = '#0f172a';
        ctx.beginPath();
        ctx.moveTo(110, 1385);
        ctx.lineTo(390, 1385);
        ctx.stroke();
        ctx.fillStyle = '#334155';
        ctx.font = '22px Arial';
        ctx.fillText(template.principalTitle, 110, 1420);
      }
    }
    if (template.fieldConfig.showQrCode) await drawQrOnCanvas(ctx, payload, 690, 1290, 210, template.primaryColor);

    ctx.fillStyle = template.primaryColor;
    ctx.fillRect(0, 1470, canvas.width, 90);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = 'bold 28px Arial';
    ctx.fillText(`VALID UPTO: ${template.validUntil}`, 70, 1528);
    ctx.textAlign = 'right';
    ctx.font = '26px monospace';
    ctx.fillText(`HELPLINE: ${template.helplinePhone}`, 910, 1528);
  }

  ctx.restore();
  const link = document.createElement('a');
  link.download = formatIdCardFilename(template.cardType, card.idCode, card.fullName, side);
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  link.remove();
}
