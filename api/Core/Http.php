<?php

namespace Core;

class Http
{
    
    
    public static function get(string $url, int $timeoutSeconds = 8, array $headers = [], ?int $connectTimeoutSeconds = null): string
    {
        // Sin User-Agent, algunos servidores oficiales (el Ministerio de España) devuelven 503 a las peticiones automáticas
        // aunque el mismo fichero se descargue bien desde un navegador. Se identifica la aplicación, salvo que quien llama
        // ponga la suya (el geocodificador y la fuente de Italia ya la ponen).
        $hasAgent = false;
        foreach ($headers as $header) {
            if (stripos($header, 'User-Agent:') === 0) {
                $hasAgent = true;
            }
        }
        if (!$hasAgent) {
            $headers[] = 'User-Agent: Mozilla/5.0 (compatible; GasolineraPlus/1.0; +https://gasolineraplus.app)';
        }
        $ch = curl_init($url);
        if ($connectTimeoutSeconds !== null) {
            curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, $connectTimeoutSeconds);
        }
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $timeoutSeconds,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_HTTPHEADER => $headers,
        ]);
        $body = curl_exec($ch);
        $error = curl_error($ch);
        $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        

        if ($body === false || $error) {
            throw new \RuntimeException("GET $url failed: $error");
        }
        if ($status >= 400) {
            throw new \RuntimeException("GET $url returned HTTP $status");
        }
        return $body;
    }
}
