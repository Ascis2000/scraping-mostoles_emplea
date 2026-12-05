
const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs/promises');
const path = require('path');

const URL = 'https://mostolesemplea.es/';

function normalizarClave(texto) {
    return texto
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
}

function limpiarDescripcion(texto) {
    return texto
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function parsearValorDetalle(clave, valor) {
    if (clave === 'numero_de_plazas_a_cubrir' && /^\d+$/.test(valor)) {
        return Number(valor);
    }
    return valor;
}

function filtrarOfertas(ofertas, criterios = {}) {
    const texto = (criterios.texto || '').trim().toLowerCase();
    const contrato = (criterios.contrato || 'todas').trim();
    const jornada = (criterios.jornada || 'todas').trim();
    const zona = (criterios.zona || 'todas').trim();
    const minPlazas = Number(criterios.minPlazas || 0);

    return ofertas.filter((oferta) => {
        const det = oferta.detalles || {};
        const plazas = Number(det.numero_de_plazas_a_cubrir ?? 0);

        if (minPlazas > 0 && plazas < minPlazas) return false;
        if (contrato !== 'todas' && det.tipo_de_contrato !== contrato) return false;
        if (jornada !== 'todas' && det.jornada_laboral !== jornada) return false;
        if (zona !== 'todas' && det.zona !== zona) return false;

        if (texto) {
            const hayTexto = [
                oferta.titulo,
                oferta.referencia,
                oferta.descripcion,
                det.puesto,
                det.tipo_de_contrato,
                det.jornada_laboral,
                det.horario,
                det.zona,
                det.ultima_modificacion,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(texto);

            if (!hayTexto) return false;
        }

        return true;
    });
}

async function obtenerOfertas() {
    try {
        const respuesta = await axios.get(URL, {
            timeout: 15000,
            headers: {
                'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept-Language': 'es-ES,es;q=0.9',
            },
        });

        const $ = cheerio.load(respuesta.data);
        const tarjetas = $('.grid-cards-item');

        console.log('Ofertas encontradas:', tarjetas.length);

        const ofertas = [];

        tarjetas.each((i, elemento) => {
            const tarjeta = $(elemento);

            const enlace = tarjeta.find('a[href]').first().attr('href') || '';
            const urlOferta = enlace ? new URL(enlace, URL).href : null;

            const oferta = {
                titulo: tarjeta.find('.card-oferta--title').text().trim(),
                referencia: tarjeta
                    .find('.card-oferta--id span')
                    .text()
                    .replace(/^REF:\s*/i, '')
                    .trim(),
                descripcion: limpiarDescripcion(
                    tarjeta.find('.card-oferta--description').text()
                ),
                url: urlOferta,
                detalles: {},
            };

            tarjeta.find('.card-oferta--body-content strong').each((j, el) => {
                const etiquetaRaw = $(el).text().replace(/:\s*$/, '').trim();
                if (!etiquetaRaw) return;

                const clave = normalizarClave(etiquetaRaw);
                const parrafo = $(el).closest('p');

                let valor = parrafo.next('p').text().trim();
                if (!valor && parrafo.length) {
                    const textoCompleto = parrafo.text().trim();
                    const idx = textoCompleto.indexOf(':');
                    valor = idx !== -1 ? textoCompleto.slice(idx + 1).trim() : '';
                }

                if (clave) {
                    oferta.detalles[clave] = parsearValorDetalle(clave, valor);
                }
            });

            ofertas.push(oferta);
        });

        if (ofertas.length === 0) {
            throw new Error('No se encontraron ofertas; no se sobrescribe ofertas.js');
        }

        const payload = {
            actualizado: new Date().toLocaleString('es-ES', {
                timeZone: 'Europe/Madrid',
            }),
            total: ofertas.length,
            ofertas,
        };

        const rutaSalidaJs = path.join(__dirname, 'ofertas.json');
        const contenidoJs = `window.DATOS_EMPLEO = ${JSON.stringify(payload, null, 2)};\n`;
        await fs.writeFile(rutaSalidaJs, contenidoJs, 'utf8');

        console.log('Total de ofertas extraídas:', ofertas.length);
        console.log('Archivo generado:', rutaSalidaJs);

        return ofertas;
    } catch (error) {
        console.error('Error:', error.message);
        process.exitCode = 1;
        return [];
    }
}

if (require.main === module) {
    obtenerOfertas();
}

module.exports = { obtenerOfertas, filtrarOfertas };