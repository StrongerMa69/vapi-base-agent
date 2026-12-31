# Rehearsal preview render (probe mode). NOT the submission video:
# bounty requires unedited end-to-end recording with the real paid call.
import subprocess, textwrap
from PIL import Image, ImageDraw, ImageFont
W,H=1280,720
font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",26)
big=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",44)
slides=[
 ("RouteScout — vAPI Call x402 Base Agent", "PREVIEW / REHEARSAL — final tx step PENDING\nZero-dependency Node agent, hard spending policy", 8),
 ("Tests: 7/7 pass", "keccak vectors · RFC6979 sign/recover\npolicy tamper rejection · payload recovery\nsettlement log verification", 12),
 ("Live probe (free)", "POST api.vapinetwork.ai/shim/lifi/chains -> HTTP 402\nexact · eip155:8453 · 0.001 USDC\npayTo 0x29A57013...ef27984 · policy APPROVED", 18),
 ("Paid call — PENDING FUNDING", "node src/agent.mjs --pay\nEIP-3009 exact authorization, 120s, single-use nonce\nNeeds >=0.001 Base USDC + Sir approval. NOT faked.", 18),
 ("Verify + brief", "Base RPC receipt + exact USDC Transfer log\nproof.json + brief.md for next agent decision\nReproduce <10 min: clone, test, probe, pay", 14),
]
import os
os.makedirs("/tmp/vapi_frames",exist_ok=True)
for i,(title,body,dur) in enumerate(slides):
    img=Image.new("RGB",(W,H),(13,17,23)); d=ImageDraw.Draw(img)
    d.text((60,80),title,font=big,fill=(88,166,255))
    y=200
    for line in body.split("\n"):
        for w in textwrap.wrap(line,58) or [""]:
            d.text((60,y),w,font=font,fill=(230,237,243)); y+=42
    d.text((60,H-70),"RouteScout preview — no mainnet tx yet, cash $0",font=font,fill=(248,81,73))
    img.save(f"/tmp/vapi_frames/{i}.png")
    open(f"/tmp/vapi_frames/{i}.txt","w").write(str(dur))
with open("/tmp/vapi_frames/list.txt","w") as f:
    for i,(_,_,dur) in enumerate(slides):
        f.write(f"file '/tmp/vapi_frames/{i}.png'\nduration {dur}\n")
    f.write(f"file '/tmp/vapi_frames/{len(slides)-1}.png'\n")
subprocess.run(["ffmpeg","-y","-f","concat","-safe","0","-i","/tmp/vapi_frames/list.txt",
 "-vf","fps=30,format=yuv420p","-c:v","libx264","-preset","veryfast",
 os.path.expanduser("~/workspace/vapi-base-agent/video/preview-pending-tx.mp4")],check=True,capture_output=True)
print("rendered")
