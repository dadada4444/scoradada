// Liste des jeux disponibles. Pour ajouter un jeu : créer un fichier sur le même modèle et l'ajouter ici.
import skullking from './skullking.js';
import barbu from './barbu.js';
import ttr from './ttr.js';
import tarot from './tarot.js';

export const GAMES = { skullking, barbu, ttr, tarot };

export const gameInfo = (type) => GAMES[type] || { id: type, name: type, emoji: '🎲', theme: 'default', color: '#6d4ad6', rule: 'max' };
