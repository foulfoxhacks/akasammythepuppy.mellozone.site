// FoulFoxHacks custom asset shader: textured PBR + masked hue shift, glow, rainbow and AudioLink.
// Mask map: R = metallic, G = smoothness, B = glow mask, A = color-change mask.
// AudioLink is read from the global _AudioTexture, so no AudioLink package is needed.
Shader "FoulFoxHacks/Custom Asset"
{
    Properties
    {
        _MainTex ("Base Color", 2D) = "white" {}
        _Color ("Tint", Color) = (1,1,1,1)
        _MaskMap ("Mask (R Metal, G Smooth, B Glow, A Color)", 2D) = "white" {}
        _Metallic ("Metallic", Range(0,1)) = 1
        _Glossiness ("Smoothness", Range(0,1)) = 1
        [Header(Color)]
        _HueShift ("Hue Shift", Range(0,1)) = 0
        [Toggle] _Rainbow ("Rainbow Cycle", Float) = 0
        _RainbowSpeed ("Rainbow Speed", Float) = 0.15
        [Header(Glow)]
        _Glow ("Glow Strength", Range(0,4)) = 0
        [Header(AudioLink)]
        [Toggle] _AudioLinkOn ("AudioLink", Float) = 0
        [IntRange] _ALBand ("Band (0 Bass .. 3 Treble)", Range(0,3)) = 0
        _ALStrength ("AudioLink Glow", Range(0,8)) = 3
        _ALSpread ("Pulse Travel", Range(0,64)) = 24
        [Header(Pulse Direction)]
        [Enum(Radial,0,Around Ring,1)] _TravelMode ("Travel Mode", Float) = 0
        _TravelCenter ("Travel Center (object space)", Vector) = (0,0,0,0)
        _TravelMin ("Travel Start Distance", Float) = 0
        _TravelMax ("Travel End Distance", Float) = 0.1
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" "VRCFallback"="Standard" }
        Cull Off
        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows
        #pragma target 3.5

        sampler2D _MainTex, _MaskMap, _AudioTexture;
        float4 _Color, _AudioTexture_TexelSize;
        half _Metallic, _Glossiness, _HueShift, _Rainbow, _RainbowSpeed, _Glow;
        half _AudioLinkOn, _ALBand, _ALStrength, _ALSpread, _TravelMode, _TravelMin, _TravelMax;
        float4 _TravelCenter;

        struct Input { float2 uv_MainTex; float3 worldPos; };

        float3 HueRotate(float3 c, float turns)
        {
            float s, co; sincos(turns * 6.2831853, s, co);
            float3 k = 0.57735027;
            return c * co + cross(k, c) * s + k * dot(k, c) * (1 - co);
        }

        float AudioPulse(float delay)
        {
            if (_AudioLinkOn < 0.5 || _AudioTexture_TexelSize.z <= 16) return 0;
            float2 uv = (float2(floor(delay), _ALBand) + 0.5) * _AudioTexture_TexelSize.xy;
            return tex2Dlod(_AudioTexture, float4(uv, 0, 0)).r;
        }

        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            float4 mask = tex2D(_MaskMap, IN.uv_MainTex);
            float3 baseCol = tex2D(_MainTex, IN.uv_MainTex).rgb * _Color.rgb;
            float3 local = mul(unity_WorldToObject, float4(IN.worldPos, 1)).xyz;
            float3 d = local - _TravelCenter.xyz;
            float travel = _TravelMode > 0.5
                ? abs(atan2(d.x, d.z)) / 3.14159265                     // 0 at one end of the ring, 1 at the other
                : saturate((length(d) - _TravelMin) / max(_TravelMax - _TravelMin, 1e-4));
            float hue = _HueShift + _Rainbow * (_Time.y * _RainbowSpeed + travel * 0.25);
            float3 col = lerp(baseCol, saturate(HueRotate(baseCol, hue)), mask.a);
            o.Albedo = col;
            o.Metallic = _Metallic * mask.r;
            o.Smoothness = _Glossiness * mask.g;
            float pulse = AudioPulse(travel * _ALSpread);
            o.Emission = col * mask.b * (_Glow + pulse * _ALStrength);
            o.Alpha = 1;
        }
        ENDCG
    }
    FallBack "Standard"
}
