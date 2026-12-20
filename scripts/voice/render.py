from piper_tts import PiperVoice,SynthesisConfig
import numpy as np
import onnxruntime as ort
from pathlib import Path
import json,wave,subprocess
orig=ort.InferenceSession
def session(*args,**kwargs):
    opts=ort.SessionOptions();opts.intra_op_num_threads=3;opts.inter_op_num_threads=1
    kwargs['sess_options']=opts
    return orig(*args,**kwargs)
ort.InferenceSession=session
v=PiperVoice.load("voice.onnx")
lines=json.loads(Path(__file__).with_name('base.json').read_text())
lines.update({'short':'Для уверенного вывода пяти матчей мало, но как ориентир эта серия полезна.','aligned':'И у хозяев дома, и у гостей на выезде видна одна и та же тенденция.','mixed':'Здесь домашняя и выездная статистика расходятся. Я бы не стал переоценивать одну удачную серию.','sparse':'Свежих данных о соперниках мало. К этому варианту я бы отнёсся осторожно.'})
for i,words in enumerate(['ни разу','один раз','два раза','три раза','четыре раза','все пять раз']):
 for side,intro in [('h','В пяти последних домашних играх хозяев'),('a','В пяти выездных матчах гостей')]:
  lines[side+str(i)]=intro+(' этот вариант прошёл '+words+'.' if i else ' такой исход не прошёл ни разу.')
for i in range(0,12):
 for d,prefix in [('u','не больше'),('o','не меньше')]:
  if i==0 and d=='o':continue
  if i==0: lines[d+str(i)]='Здесь нужен сухой матч.';continue
  lines[d+str(i)]='Для прохода нужно '+prefix+' '+['нуля','одного','двух','трёх','четырёх','пяти','шести','семи','восьми','девяти','десяти','одиннадцати'][i]+'.'
lines.update(json.loads(Path(__file__).with_name('series.json').read_text()))
def render(k,t):
 f=Path(k+'.wav')
 data=np.concatenate([x.audio_float_array for x in v.synthesize(t,SynthesisConfig(length_scale=1.04,noise_scale=.48,noise_w_scale=.32))])
 ii=np.nonzero(np.abs(data)>.008)[0]
 audio=data[max(0,ii[0]-1400):ii[-1]+2450]
 with wave.open(str(f),'w') as w:
  w.setparams((1,2,22050,0,'NONE',''));w.writeframes((audio*31000).clip(-32760,32760).astype('<i2').tobytes())
 with wave.open(str(f)) as w:return w.readframes(w.getnframes())
bank={};seq=0;buf=b'\0'*8820
def finish():
 with wave.open('master.wav','w') as w:w.setparams((1,2,22050,0,'NONE',''));w.writeframes(buf)
 subprocess.run(['ffmpeg','-loglevel','error','-y','-i','master.wav','-af','highpass=f=70,acompressor=threshold=0.16:ratio=2:attack=15:release=110:makeup=1.35,alimiter=limit=0.93','-ar','24000','-b:a','64k',f'denis{seq}.mp3'],check=True)
for k,t in lines.items():
 if k=='cyberhome':finish();seq+=1;buf=b'\0'*8820
 b=render(k,t)
 if len(buf+b)>64*44100:finish();seq+=1;buf=b'\0'*8820
 bank[k]=[seq,round(len(buf)/44100,4),round(len(b)/44100+.03,4)]
 buf+=b+b'\0'*7056
 print(k,flush=True)
finish()
Path('bank.json').write_text(json.dumps(bank,separators=(',',':')))
# Install clips and the corresponding time offsets as one version.
import shutil, re
public = Path(__file__).resolve().parents[2] / "public"
index = public / "index.html"
html, count = re.subn(r"^const voiceBank=.*;$", "const voiceBank="+Path("bank.json").read_text()+";", index.read_text(), flags=re.M)
if count != 1:
    raise RuntimeError("Missing or duplicate voiceBank")
for i in range(seq + 1):
    shutil.copyfile(f"denis{i}.mp3", public / f"denis{i}.mp3")
index.write_text(html)
