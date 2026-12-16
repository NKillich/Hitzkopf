const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const Anthropic = require('@anthropic-ai/sdk').Anthropic;

// 3D-Generator: Claude baut aus einer Beschreibung („Giraffe“) eine Spielzeug-Figur aus Grundformen.
// Ausgabe = JSON nach SCHEMA; die App prüft und begrenzt alles noch einmal (src/projects/Generator3D/core/aiSpec.js).
// Höchstens DAILY_LIMIT Anfragen pro Gerät (UID) und Tag. Schlüssel nur als Secret ANTHROPIC_API_KEY.

const SECRETS = ['ANTHROPIC_API_KEY'];
const MODEL = 'claude-opus-5-5';
const DAILY_LIMIT = 15;
const USAGE = 'generator3dUsage';

const db = () => admin.firestore();
const fail = (code, msg) => new functions.https.HttpsError(code, msg);

const VEC3 = { type: 'array', items: { type: 'number' } };
const SHAPE = {
    type: 'object',
    additionalProperties: false,
    required: ['type', 'center', 'end', 'size', 'radius', 'radius2', 'rot', 'subtract'],
    properties: {
        type: { type: 'string', enum: ['sphere', 'ellipsoid', 'capsule', 'cone', 'box', 'cylinder', 'torus'] },
        center: VEC3,
        end: VEC3,
        size: VEC3,
        radius: { type: 'number' },
        radius2: { type: 'number' },
        rot: { type: 'number' },
        subtract: { type: 'boolean' },
    },
};
const SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['name', 'parts'],
    properties: {
        name: { type: 'string' },
        parts: {
            type: 'array',
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['name', 'color', 'finish', 'paint', 'shapes'],
                properties: {
                    name: { type: 'string' },
                    color: { type: 'string' },
                    finish: { type: 'string', enum: ['matt', 'glanz'] },
                    paint: { type: 'boolean' },
                    shapes: { type: 'array', items: SHAPE },
                },
            },
        },
    },
};

const SYSTEM_PROMPT = `You design simple, chunky, toy-like 3D figures for children, built from smooth primitive shapes.
The figure will be cut in half along the plane z = 0 and the half is glued to a mirror, so the mirror completes the figure.
Therefore:
- Coordinates: x = right, y = up, z = out of the mirror. Units: the whole figure fits in about 100 units (x and y between -50 and 50).
- Model the figure seen from its most recognisable SIDE (animals: side view, head to the right). Its outline lies in the x-y plane.
- Every solid shape must be centred on z = 0 or touch z = 0 (z-extent includes 0), so the half can be printed lying on its flat back without supports. Depth (z) of the main body about 25–45 units in total.
- Style: very reduced, rounded, few parts, no thin details (nothing thinner than 6 units), like a wooden or plastic toy. Use 3–20 shapes in total.
- Shapes are blended softly. Shape fields (all fields must be present; unused ones = 0 or [0,0,0]):
  sphere: center, radius · ellipsoid: center, size = radii [rx,ry,rz], rot = rotation around z in degrees
  capsule: center = start point, end = end point, radius · cone: center = start, end, radius = start radius, radius2 = end radius
  box: center, size = half extents [hx,hy,hz], radius = corner rounding, rot · cylinder (vertical axis y): center, radius, size[1] = half height, radius2 = rounding
  torus (ring in the x-y plane): center, radius = ring radius, radius2 = tube radius, size[0] = half arc angle in degrees (180 = full ring, 90 = upper half arch), rot
  subtract = true carves the shape out of its part.
- Parts: each part has one colour (hex like "#FF8A3D"), finish "matt" or "glanz". The FIRST part must be the main body (solid). Later parts are drawn on top.
- paint = true parts add no volume: they colour the surface (eyes, spots, mouth, buttons). For paint parts only the x-y position matters: use sphere (circle with radius), ellipsoid (ellipse with size[0], size[1]) or box (rounded rectangle with half extents size[0], size[1], radius). Keep eyes at least 4 units in diameter.
- Use friendly, saturated toy colours. Part names in German. "name" = short German name of the figure.`;

/** Zählt eine Anfrage für diese UID; false, wenn das Tageslimit erreicht ist */
async function takeQuota(uid) {
    const ref = db().collection(USAGE).doc(uid);
    const day = new Date().toISOString().slice(0, 10);
    return db().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const cur = snap.exists && snap.data().day === day ? snap.data().count || 0 : 0;
        if (cur >= DAILY_LIMIT) return false;
        tx.set(ref, { day, count: cur + 1, at: Date.now() });
        return true;
    });
}

exports.generator3dShape = functions
    .runWith({ secrets: SECRETS, maxInstances: 5, timeoutSeconds: 120, memory: '512MB' })
    .https.onCall(async (data, context) => {
        if (!context.auth) throw fail('unauthenticated', 'Anmeldung erforderlich.');
        const prompt = String(data?.prompt || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        if (prompt.length < 2) throw fail('invalid-argument', 'Bitte beschreibe, was entstehen soll.');
        if (!(await takeQuota(context.auth.uid))) throw fail('resource-exhausted', `Heute sind keine KI-Figuren mehr frei (${DAILY_LIMIT} pro Tag).`);

        const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 100000, maxRetries: 1 });
        const params = {
            model: MODEL,
            max_tokens: 16000,
            output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
            system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
            messages: [{ role: 'user', content: `Figur: ${prompt}` }],
        };
        let res;
        try {
            res = await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
        } catch {
            if (!(e instanceof Anthropic.BadRequestError)) {
                functions.logger.error('3D-Generator: KI-Anfrage fehlgeschlagen', e);
                throw fail('unavailable', 'Die KI ist gerade nicht erreichbar.');
            }
            functions.logger.warn('3D-Generator: Anfrage mit Rückfall abgelehnt, ohne Rückfall erneut', e.message);
            res = await client.messages.create(params);
        }
        if (res.stop_reason === 'refusal') throw fail('failed-precondition', 'Die KI möchte diese Figur nicht bauen.');
        const out = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
        functions.logger.info('3D-Generator: Figur', { prompt, model: res.model, usage: res.usage });
        try {
            return JSON.parse(out);
        } catch {
            functions.logger.error('3D-Generator: KI-Antwort kein JSON', res.stop_reason, out.slice(0, 300));
            throw fail('internal', 'Die KI-Antwort war unvollständig.');
        }
    });
