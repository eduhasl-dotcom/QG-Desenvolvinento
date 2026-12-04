<?php
/**
 * QG do Papai — Endpoint de Upload de Mídias Leves (dev 3.5)
 *
 * Salva arquivos na própria hospedagem:
 * - /uploads/padrao/        (Galeria padrão gerenciada pelo Papai)
 * - /uploads/usuarios/{id}/ (Fotos, áudios e vídeos curtos por usuário)
 *
 * Nunca armazena mídia no Firebase; retorna apenas a URL relativa final.
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

// Permite chamadas da própria origem e subdomínios oficiais do QG do Papai
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowedOrigins = [
    'https://qgdopapai.com.br',
    'https://www.qgdopapai.com.br',
    'https://dev.qgdopapai.com.br',
    'https://chat.qgdopapai.com.br',
    'https://jogos.qgdopapai.com.br',
];

if ($origin !== '' && in_array($origin, $allowedOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
}
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Requested-With');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function respondJson(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    respondJson(405, ['ok' => false, 'error' => 'Método não permitido. Use POST.']);
}

if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
    respondJson(400, ['ok' => false, 'error' => 'Nenhum arquivo enviado.']);
}

$file = $_FILES['file'];
if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
    respondJson(400, ['ok' => false, 'error' => 'Falha no envio do arquivo.']);
}

$tmpPath = (string) ($file['tmp_name'] ?? '');
if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
    respondJson(400, ['ok' => false, 'error' => 'Arquivo temporário inválido.']);
}

$finfo = finfo_open(FILEINFO_MIME_TYPE);
$rawMimeType = $finfo ? (string) finfo_file($finfo, $tmpPath) : '';
if ($finfo) {
    finfo_close($finfo);
}
$mimeType = strtolower(trim(explode(';', $rawMimeType)[0]));

$mediaHint = strtolower(trim((string) ($_POST['mediaKind'] ?? '')));

$allowedImageMimes = [
    'image/jpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
];

$allowedAudioMimes = [
    'audio/webm' => 'webm',
    'audio/ogg' => 'ogg',
    'application/ogg' => 'ogg',
    'audio/mp4' => 'm4a',
    'audio/x-m4a' => 'm4a',
    'audio/aac' => 'aac',
    'audio/mpeg' => 'mp3',
    'audio/mp3' => 'mp3',
    'audio/wav' => 'wav',
    'audio/x-wav' => 'wav',
];

$allowedVideoMimes = [
    'video/mp4' => 'mp4',
    'video/webm' => 'webm',
    'video/quicktime' => 'mov',
    'video/3gpp' => '3gp',
];

$resolvedKind = '';
$extension = '';
$maxBytes = 5 * 1024 * 1024;
$filePrefix = 'foto_';

if (isset($allowedImageMimes[$mimeType])) {
    $resolvedKind = 'image';
    $extension = $allowedImageMimes[$mimeType];
    $imageInfo = @getimagesize($tmpPath);
    if ($imageInfo === false) {
        respondJson(415, ['ok' => false, 'error' => 'O arquivo enviado não é uma imagem válida.']);
    }
    $maxBytes = 5 * 1024 * 1024;
    $filePrefix = 'foto_';
} elseif (isset($allowedAudioMimes[$mimeType]) || ($mediaHint === 'audio' && $mimeType === 'video/webm')) {
    $resolvedKind = 'audio';
    $extension = $allowedAudioMimes[$mimeType] ?? 'webm';
    $maxBytes = 5 * 1024 * 1024;
    $filePrefix = 'audio_';
} elseif (isset($allowedVideoMimes[$mimeType])) {
    $resolvedKind = 'video';
    $extension = $allowedVideoMimes[$mimeType];
    $maxBytes = 12 * 1024 * 1024;
    $filePrefix = 'video_';
} else {
    respondJson(415, ['ok' => false, 'error' => 'Formato não aceito (' . $mimeType . '). Envie JPG, PNG, WEBP, áudio ou vídeo MP4/WEBM.']);
}

$fileSize = (int) ($file['size'] ?? 0);
if ($fileSize <= 0 || $fileSize > $maxBytes) {
    $maxMb = (int) round($maxBytes / (1024 * 1024));
    respondJson(400, ['ok' => false, 'error' => 'O arquivo deve ter no máximo ' . $maxMb . ' MB.']);
}

$scope = strtolower(trim((string) ($_POST['scope'] ?? 'usuarios')));
$rawUserId = trim((string) ($_POST['userId'] ?? ''));
$safeUserId = preg_replace('/[^a-zA-Z0-9_-]/', '', $rawUserId) ?? '';

$baseUploadsDir = __DIR__ . DIRECTORY_SEPARATOR . 'uploads';
if (!is_dir($baseUploadsDir) && !mkdir($baseUploadsDir, 0755, true) && !is_dir($baseUploadsDir)) {
    respondJson(500, ['ok' => false, 'error' => 'Não foi possível preparar a pasta uploads.']);
}
$realBaseUploads = realpath($baseUploadsDir);
if ($realBaseUploads === false) {
    respondJson(500, ['ok' => false, 'error' => 'Pasta base de uploads indisponível.']);
}

if ($scope === 'padrao' && $resolvedKind === 'image') {
    $relativeSubdir = 'uploads/padrao';
    $targetDir = $realBaseUploads . DIRECTORY_SEPARATOR . 'padrao';
} else {
    if ($safeUserId === '') {
        respondJson(400, ['ok' => false, 'error' => 'Identificador de usuário obrigatório para mídia pessoal.']);
    }
    $relativeSubdir = 'uploads/usuarios/' . $safeUserId;
    $targetDir = $realBaseUploads . DIRECTORY_SEPARATOR . 'usuarios' . DIRECTORY_SEPARATOR . $safeUserId;
}

if (!is_dir($targetDir) && !mkdir($targetDir, 0755, true) && !is_dir($targetDir)) {
    respondJson(500, ['ok' => false, 'error' => 'Não foi possível criar o diretório de destino.']);
}

$realTargetDir = realpath($targetDir);
if (
    $realTargetDir === false ||
    strpos($realTargetDir, $realBaseUploads . DIRECTORY_SEPARATOR) !== 0
) {
    respondJson(403, ['ok' => false, 'error' => 'Caminho de destino inválido.']);
}

$fileName = $filePrefix . date('Ymd_His') . '_' . bin2hex(random_bytes(5)) . '.' . $extension;
$destinationPath = $realTargetDir . DIRECTORY_SEPARATOR . $fileName;

if (!move_uploaded_file($tmpPath, $destinationPath)) {
    respondJson(500, ['ok' => false, 'error' => 'Erro ao salvar o arquivo no servidor.']);
}

$publicUrl = './' . $relativeSubdir . '/' . $fileName;

respondJson(200, [
    'ok' => true,
    'url' => $publicUrl,
    'kind' => $resolvedKind,
    'scope' => ($scope === 'padrao' && $resolvedKind === 'image') ? 'padrao' : 'usuarios',
    'userId' => ($scope === 'padrao' && $resolvedKind === 'image') ? null : $safeUserId,
    'mimeType' => $mimeType,
    'size' => $fileSize,
]);
